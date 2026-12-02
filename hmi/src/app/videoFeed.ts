// IF-04 영상 경로 한 곳 (ICD 8장, REQ-AI-001·002, REQ-HMI-008, REQ-PERF-002): 영상 연결(WsConnection) +
// 순수 상태(state/video.ts) + 실제 디코드 + 이미지 해제. HmiController가 하나 가지고, IF-03 detection을 넘겨준다.
//
// 상태와 실제 비동기 작업을 한 경로로 묶는다: 디코드는 순수 전이가 돌려준 Step.decode만 시작하므로 상태의
// 디코드 수(이 연결의 decoding + 닫힌 연결에서 남은 orphans, 최대 2)가 실제 진행 중인 디코드와 같다. 이미지는 상태가 바뀔 때마다 commit()이 이전 상태(와 방금
// 디코드된 이미지)에 있고 새 상태에 없는 것을 해제한다.

import type { DetectionData } from "../if03/messages";
import { WsConnection, type ConnEvent, type Deps } from "../net/wsConnection";
import {
  detectionReceived, frameArrived, frameDecoded, imagesOf, initialVideo, latencyView, videoClosed, videoOpened, videoStopped,
  videoTick, videoView, type LatencyView, type Step, type VideoState, type VideoView,
} from "../state/video";
import type { Clocks } from "../state/view";

/** IF-04 영상. 디코드와 이미지 해제는 주입한다: 브라우저는 createImageBitmap·close, 시험은 가짜 */
export interface VideoDeps<I> {
  url: string;
  decode(jpeg: Uint8Array<ArrayBuffer>): Promise<I>; // 실패하면 reject (ICD 8.2 규칙 4)
  release(image: I): void; // 상태에서 빠진 이미지 (버림, 다음 프레임 표시, 닫힌 연결의 늦은 디코드 결과, stop)
}

export interface FeedDeps<I> extends Deps {
  clocks(): Clocks;
  video: VideoDeps<I>;
}

export interface FeedView<I> {
  video: VideoView<I>;
  latency: LatencyView;
}

const feedView = <I>(s: VideoState<I>, t: Clocks): FeedView<I> => ({ video: videoView(s, t), latency: latencyView(s, t) });

/** 영상 경로가 없는 컨트롤러(IF-04에 접속하지 않음)의 화면: 접속 중, 프레임·표본 없음 */
export const idleFeedView: FeedView<never> = feedView(initialVideo<never>(), { wall: 0, mono: 0 });

export class VideoFeed<I> {
  private state: VideoState<I> = initialVideo();
  private readonly connection: WsConnection;

  /** changed: 이 경로의 사건(프레임, 디코드 끝, 연결, 기한)으로 상태가 바뀌었을 때 (HmiController가 화면을 다시 낸다) */
  constructor(
    private readonly deps: FeedDeps<I>,
    private readonly changed: () => void,
    private readonly log: (msg: string) => void,
  ) {
    this.connection = new WsConnection(
      deps.video.url,
      { onMessage: (d) => this.onMessage(d), onState: (ev) => this.onState(ev) },
      deps,
    );
  }

  start(): void {
    this.connection.start();
  }

  /** 연결을 닫고 모든 이미지를 해제한다 (화면의 마지막 프레임 포함). 진행 중이던 디코드의 결과도 끝나는 대로 해제된다 */
  stop(): void {
    this.connection.stop();
    this.commit(videoStopped(this.state));
  }

  /** IF-03에서 받은 detection. 화면은 호출자(HmiController.onText)가 한 번 낸다 */
  detection(det: DetectionData): void {
    this.commit(detectionReceived(this.state, det, this.deps.clocks()));
  }

  /** 보류 기한 판정 (50ms마다). 표시할 프레임이 생길 때만 화면을 다시 낸다 */
  tick(): void {
    this.emitIfChanged(() => this.commit(videoTick(this.state, this.deps.clocks())));
  }

  view(t: Clocks): FeedView<I> {
    return feedView(this.state, t);
  }

  private onMessage(data: unknown): void {
    this.emitIfChanged(() => this.run(frameArrived(this.state, data)));
  }

  private onState(ev: ConnEvent): void {
    switch (ev.state) {
      case "OPEN":
        this.emitIfChanged(() => this.commit(videoOpened(this.state, this.deps.clocks())));
        return;
      case "WAITING_RETRY":
        this.log(`IF-04 영상 연결 끊김 (${ev.reason}), ${ev.retryInMs}ms 후 재접속`);
        this.emitIfChanged(() => this.commit(videoClosed(this.state)));
        return;
      case "CONNECTING":
        return; // 닫힘은 WAITING_RETRY가 이미 알렸다 (영상에는 기준선 재설정이 없다)
    }
  }

  /** 전이 하나를 반영하고, 그 전이가 정한 디코드를 시작한다. 디코드가 끝나면 그 결과로 다시 전이한다 */
  private run(step: Step<I>, incoming?: I): void {
    this.commit(step.state, incoming);
    const d = step.decode;
    if (d === null) return;
    const done = (image: I | null) =>
      this.emitIfChanged(() => this.run(frameDecoded(this.state, d.order, image, this.deps.clocks()), image ?? undefined));
    // 동기로 throw하는 decode도 실패로 끝내 자리를 돌려받는다 (끝남은 늘 비동기로: 전이 도중에 다시 들어오지 않게)
    let pending: Promise<I>;
    try {
      pending = this.deps.video.decode(d.jpeg);
    } catch (e) {
      pending = Promise.reject(e);
    }
    pending.then(done, () => done(null));
  }

  /** 상태를 바꾸고, 이전 상태와 incoming에 있던 이미지 중 새 상태에 없는 것을 해제한다 */
  private commit(next: VideoState<I>, incoming?: I): void {
    const prev = this.state;
    this.state = next;
    const keep = imagesOf(next);
    const old = imagesOf(prev);
    if (incoming !== undefined) old.add(incoming);
    for (const img of old) if (!keep.has(img)) this.deps.video.release(img);
  }

  private emitIfChanged(f: () => void): void {
    const before = this.state;
    f();
    if (this.state !== before) this.changed();
  }
}
