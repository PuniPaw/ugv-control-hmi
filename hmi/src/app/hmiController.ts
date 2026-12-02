// HMI 동작의 한 곳: 연결(IF-03 GW, IF-04 영상) + 상태(hmiState, video) + 주기 판정(tick, videoTick) + 화면 판정(present).
// 시계·소켓·타이머는 주입받으므로, 늦음 → 기준선 재설정 → 새 기준선으로 FRESH까지의 순환을 가짜 시계로 시험한다.
// 연결 이벤트를 상태에 어떻게 반영할지(열림/끊김/재설정)는 여기서 정한다: state/ 층은 전송 층을 모른다.
// App.vue는 onChange로 받은 View를 그리기만 한다.

import { WsConnection, type ConnEvent, type Deps } from "../net/wsConnection";
import { commandText, parseIf03, type CommandSpec } from "../if03/messages";
import { acknowledge, alertConditions, alertRows, emptyAlerts, reconcile, type AlertList, type AlertRow } from "../state/alerts";
import { cancelDraft, commandSent, draftCommand } from "../state/commands";
import {
  connectionLost, connectionOpened, initialState, needsResync, receiveMessage, resyncStarted, type HmiState,
} from "../state/hmiState";
import {
  detectionReceived, frameArrived, frameDecoded, imagesOf, initialVideo, latencyView, videoClosed, videoOpened, videoTick,
  videoView, type LatencyView, type VideoState, type VideoView,
} from "../state/video";
import { commandBlock, present, type ConnView, type Presented } from "../state/view";

/** IF-04 영상 (ICD 8장). 디코드와 이미지 해제는 주입한다: 브라우저는 createImageBitmap·close, 시험은 가짜 */
export interface VideoDeps<I> {
  url: string;
  decode(jpeg: Uint8Array<ArrayBuffer>): Promise<I>; // 실패하면 reject (ICD 8.2 규칙 4)
  release(image: I): void; // 상태에서 빠진 이미지 (버림, 다음 프레임 표시, 버린 프레임의 늦은 디코드 결과)
}

export interface ControllerDeps<I = unknown> extends Deps {
  now(): number; // HMI 벽시계 (ms): 메시지 수신 시각, 신선도, 영상 받은 시각·표시 시각(지연 표본)
  monotonic(): number; // 단조 시계 (ms): 재접속 카운트다운, 명령 결과 대기 경과
  newReqId(): string; // 명령마다 유일한 req_id (ICD 7.2). 보낼 때마다 새로 발급
  video?: VideoDeps<I>; // 없으면 IF-04에 접속하지 않는다
}

export type View<I = unknown> = {
  state: HmiState;
  conn: ConnView;
  alerts: AlertRow[];
  video: VideoView<I>;
  latency: LatencyView;
} & Presented;

export class HmiController<I = unknown> {
  private state: HmiState = initialState();
  private conn: ConnView = { state: "CONNECTING", cause: "first" };
  // 경고는 이력이 있다(확인, 해제됨): 화면을 판정할 때마다 지금 조건으로 맞춘다 (REQ-HMI-003·004, state/alerts.ts)
  private alerts: AlertList = emptyAlerts();
  // 영상 매칭·표시 상태 (state/video.ts). IF-03 detection과 IF-04 프레임이 함께 입력이다. 이미지 핸들을 가지므로 HmiState와 따로 둔다
  private video: VideoState<I> = initialVideo();
  private readonly connection: WsConnection;
  private readonly videoConnection: WsConnection | null;

  constructor(
    url: string,
    private readonly deps: ControllerDeps<I>,
    private readonly onChange: (v: View<I>) => void,
    private readonly log: (msg: string) => void = () => {},
  ) {
    this.connection = new WsConnection(
      url,
      { onMessage: (d) => typeof d === "string" && this.onText(d), onState: (ev) => this.onState(ev) },
      deps,
    );
    this.videoConnection = deps.video
      ? new WsConnection(deps.video.url, { onMessage: (d) => this.onVideoData(d), onState: (ev) => this.onVideoState(ev) }, deps)
      : null;
  }

  /**
   * 지금 시각으로 판정한 화면 (App.vue와 시험이 같은 경로를 쓴다). 경고 목록도 이 판정의 조건으로 맞춘다.
   * 상태가 바뀔 때마다(메시지, 연결 이벤트, 명령)와 tick(250ms)마다 불리므로, 조건이 생긴 뒤 경고가 화면에
   * 반영되기까지는 메시지로 바뀌는 조건이면 즉시, 시간으로 바뀌는 조건(신선도)이면 250ms 안이다
   */
  view(): View<I> {
    const clocks = { wall: this.deps.now(), mono: this.deps.monotonic() };
    const p = present(this.state, this.conn, clocks);
    this.alerts = reconcile(this.alerts, alertConditions(this.state, this.conn, p.fresh, clocks.wall));
    return {
      state: this.state, conn: this.conn, alerts: alertRows(this.alerts),
      video: videoView(this.video, clocks.wall), latency: latencyView(this.video, clocks.wall), ...p,
    };
  }

  start(): void {
    this.connection.start();
    this.videoConnection?.start();
  }

  stop(): void {
    this.connection.stop();
    this.videoConnection?.stop();
    this.setVideo(videoClosed(this.video)); // 디코드 중인 프레임의 늦은 결과는 무시되고 해제된다
  }

  /**
   * 영상 보류 기한 판정 (App.vue가 50ms마다 부른다, ICD 8.3 "50ms 이하 간격"). 표시할 프레임이 생길 때만 화면을 다시 낸다.
   * "영상 수신 없음"(1.0s)은 시간으로만 바뀌므로 tick(250ms)의 화면 판정이 반영한다
   */
  videoTick(): void {
    this.setVideo(videoTick(this.video, this.deps.now()));
  }

  /** 주기 판정 (App.vue가 250ms마다 부른다): 늦음이 이어지면 기준선 재설정 (ICD 7장). 화면도 다시 판정 */
  tick(): void {
    if (needsResync(this.state, this.deps.now())) {
      this.log("IF-03 데이터 지연이 이어져 기준선 재설정 (재접속)");
      this.connection.resync();
    }
    this.onChange(this.view());
  }

  /** 명령 버튼: 확인 절차를 시작한다. 아직 보내지 않는다 (REQ-CMD-001). 다시 시도도 새 명령으로 이 경로다 */
  requestCommand(spec: CommandSpec): void {
    this.update({ ...this.state, commands: draftCommand(this.state.commands, spec) });
  }

  cancelCommand(): void {
    this.update({ ...this.state, commands: cancelDraft(this.state.commands) });
  }

  /**
   * 운용자 확인: 확인을 기다리던 명령을 새 req_id로 보낸다. 지금 보낼 수 없으면(REQ-CMD-004: GW 연결 없음,
   * 차량 링크 LOST) 보내지 않고 확인 단계에 그대로 둔다. 같은 req_id로 다시 보내는 경로는 없다 (이슈 #27)
   */
  confirmCommand(): void {
    const draft = this.state.commands.draft;
    if (draft === null || commandBlock(this.state, this.conn) !== null) return;
    const reqId = this.deps.newReqId();
    if (!this.connection.send(commandText(reqId, draft))) return;
    this.update({ ...this.state, commands: commandSent(this.state.commands, reqId, this.deps.monotonic()) });
  }

  /** 운용자가 경고 하나를 확인 (REQ-HMI-003, 표 3-2) */
  acknowledgeAlert(id: number): void {
    this.alerts = acknowledge(this.alerts, id);
    this.onChange(this.view());
  }

  private update(state: HmiState): void {
    this.state = state;
    this.onChange(this.view());
  }

  /** IF-03 텍스트 하나: 형식이 틀리면 폐기·계수(REQ-HMI-007). detection은 영상 매칭에도 넣는다(ICD 8.3) */
  private onText(text: string): void {
    const at = this.deps.now();
    const m = parseIf03(text);
    this.state = receiveMessage(this.state, m, at);
    if (m?.type === "detection") this.setVideo(detectionReceived(this.video, m.data, at), undefined, false);
    this.onChange(this.view());
  }

  /** IF-04 메시지 하나: 규칙 1~3을 통과하면 디코드를 시작한다. 끝나면(성공·실패) 그 시각으로 판정한다 (ICD 8.2) */
  private onVideoData(data: unknown): void {
    const { state, decode } = frameArrived(this.video, data);
    this.setVideo(state);
    if (decode === null || !this.deps.video) return;
    this.deps.video.decode(decode.jpeg).then(
      (image) => this.setVideo(frameDecoded(this.video, decode.order, image, this.deps.now()), image),
      () => this.setVideo(frameDecoded(this.video, decode.order, null, this.deps.now())),
    );
  }

  private onVideoState(ev: ConnEvent): void {
    switch (ev.state) {
      case "OPEN":
        this.setVideo(videoOpened(this.video, this.deps.now()));
        return;
      case "WAITING_RETRY":
        this.log(`IF-04 영상 연결 끊김 (${ev.reason}), ${ev.retryInMs}ms 후 재접속`);
        this.setVideo(videoClosed(this.video));
        return;
      case "CONNECTING":
        return; // 닫힘은 WAITING_RETRY가 이미 알렸다 (영상에는 resync가 없다)
    }
  }

  /**
   * 영상 상태를 바꾼다. 이전 상태와 incoming(방금 디코드된 이미지)에 있던 이미지 중 새 상태에 없는 것을 해제하고,
   * 상태가 바뀌었으면(emit) 화면을 다시 낸다
   */
  private setVideo(next: VideoState<I>, incoming?: I, emit = true): void {
    const prev = this.video;
    this.video = next;
    const release = this.deps.video?.release;
    if (release) {
      const keep = imagesOf(next);
      const old = imagesOf(prev);
      if (incoming !== undefined) old.add(incoming);
      for (const img of old) if (!keep.has(img)) release(img);
    }
    if (emit && next !== prev) this.onChange(this.view());
  }

  private onState(ev: ConnEvent): void {
    switch (ev.state) {
      case "OPEN": {
        this.state = connectionOpened(this.state, this.deps.now());
        this.conn = ev;
        break;
      }
      case "WAITING_RETRY":
        this.log(`IF-03 연결 끊김 (${ev.reason}), ${ev.retryInMs}ms 후 재접속`);
        this.state = connectionLost(this.state);
        this.conn = { state: ev.state, failures: ev.failures, retryAtMono: this.deps.monotonic() + ev.retryInMs };
        break;
      case "CONNECTING":
        switch (ev.cause) {
          case "resync":
            // 재설정은 연결 끊김이 아니다: 궤적은 끊지 않는다(텔레메트리 seq 간격으로 apply()가 정한다).
            // 연결 범위는 버리고, 명령은 결과 미확인·확인 단계 닫힘 (resyncStarted)
            this.state = resyncStarted(this.state);
            break;
          case "first":
          case "retry":
            this.state = connectionLost(this.state);
            break;
        }
        this.conn = ev;
        break;
    }
    this.onChange(this.view());
  }
}

/**
 * 명령 req_id: 128비트 난수의 16진 32자 (ICD 7.2: 1~64바이트, 명령마다 유일).
 * crypto.randomUUID는 보안 맥락(https, localhost)에서만 있으므로, 다른 PC에서 http로 연 HMI에서도 되는
 * getRandomValues를 쓴다
 */
export function randomReqId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
