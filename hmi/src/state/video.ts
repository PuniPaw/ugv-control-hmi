// 영상 프레임과 탐지 결과의 매칭·보류·표시, 영상 상태, 지연 측정 (ICD 8.2·8.3, REQ-AI-001·002, REQ-HMI-008,
// REQ-PERF-002). 순수 함수: 시각은 인자(Clocks)이고, 디코드를 언제 시작할지는 이 모듈이 정해 돌려준다(Step.decode).
// 호출자(app/videoFeed.ts)는 돌려받은 디코드만 시작하므로 상태의 "디코드 중"이 실제 진행 중인 디코드와 같다.
//
// 프레임 하나의 수명:
//   도착(frameArrived, 규칙 1~3 통과) → 디코드 중(decoding, 최대 2). 2개면 디코드 대기(waiting, 가장 최근 1개)
//   → 디코드 끝(frameDecoded): 실패면 폐기 계수(규칙 4), 성공이면 "유효한 프레임"을 이 시각에 받음.
//     자리가 났으니 디코드 대기 프레임의 디코드를 시작한다
//   → 짝인 탐지 결과가 있으면 바로 표시, 없으면 보류(held, 최대 8, 기한 받은 시각 + 0.5s)
//   → 탐지 결과가 오면(detectionReceived) 표시, 기한이 지나면(videoTick) 박스 없이 표시
// 표시하지 않고 치우는 것은 "버림"이다(폐기가 아님: 어떤 계수에도 들어가지 않는다).
//
// 프레임의 앞뒤는 도착 순서 `order`(모든 연결에 걸쳐 하나씩 늘어나는 번호)로 정한다. 그래서 새 연결의 프레임은
// 앞 연결의 어느 프레임보다도 뒤다. frame_id는 순서에 쓰지 않는다(DET 재시작·순환).
//
// 시계: 경과 판정(보류 0.5s, 영상 수신 없음 1.0s, 지연 창 10s)은 단조 시계, 지연 표본의 값(표시한 시각 − capture_ts)만
// 벽시계(epoch ms, capture_ts와 같은 시계)로 잰다. 벽시계가 보정되어도 기한 판정이 흔들리지 않게 하기 위해서다.
//
// 이미지 타입 I는 정하지 않는다(브라우저는 ImageBitmap, 시험은 아무 값). 상태에서 빠진 이미지의 해제는
// 호출자가 imagesOf()로 비교해 한다.

import type { DetectedObject, DetectionClass, DetectionData } from "../if03/messages";
import { parseFrame, sameFrame, type FrameKey } from "../if04/frame";
import type { Clocks } from "./view";

// ICD 8.3
export const DETECTION_WAIT_MAX = 32; // 짝을 못 찾은 탐지 결과 (10Hz로 3.2초)
export const HELD_MAX = 8; // 보류 프레임 (0.5초는 10fps로 5개)
export const DECODING_MAX = 2; // 디코드 중인 프레임. 넘는 것은 디코드 대기(가장 최근 1개)
export const HOLD_MS = 500; // 결과를 기다리는 최대 시간
export const NO_VIDEO_MS = 1000; // 유효한 프레임이 이만큼 넘게 없으면 "영상 수신 없음"
export const LATENCY_WINDOW_MS = 10_000; // 지연 표본 창 (표시한 시각 기준)

interface Decoding extends FrameKey {
  order: number;
}

/** 디코드를 시작할 프레임 (호출자가 decode(jpeg)를 부르고, 끝나면 frameDecoded(order, …)) */
export interface DecodeStart {
  order: number;
  jpeg: Uint8Array<ArrayBuffer>;
}

interface Waiting extends FrameKey, DecodeStart {}

interface Held<I> extends FrameKey {
  order: number;
  receivedAtMono: number; // 디코드가 끝난 시각 (ICD 8.2 "받은 시각")
  image: I;
}

/** 화면에 있는 프레임. detection이 null이면 결과 없이(기한이 지나) 표시한 것 */
export interface Shown<I> extends FrameKey {
  order: number;
  image: I;
  detection: DetectionData | null;
}

/**
 * IF-04 연결 상태. 연결이 닫히면 다음에 열릴 때까지 DISCONNECTED다(재접속 시도 중 포함).
 * 처음 접속 중(한 번도 닫히지 않음)만 CONNECTING이다 (IF-03 배너의 "GW 접속 중"과 같은 취지, SDD 8.8)
 */
export type VideoLink =
  | { kind: "CONNECTING" }
  | { kind: "OPEN"; openedAtMono: number; lastValidAtMono: number | null }
  | { kind: "DISCONNECTED" };

export interface VideoState<I> {
  link: VideoLink;
  nextOrder: number;
  decoding: Decoding[]; // 이 연결에서 디코드 중인 프레임, 도착 순서
  // 닫힌 연결에서 시작해 아직 끝나지 않은 디코드의 order. 프레임은 버렸지만 브라우저 디코드는 끝날 때까지 돌므로
  // 상한에 같이 센다: decoding + orphans ≤ DECODING_MAX가 실제로 진행 중인 디코드 수다
  orphans: number[];
  waiting: Waiting | null; // 디코드 대기: 디코드 중이 가득일 때 온 가장 최근 프레임 하나
  held: Held<I>[]; // 도착 순서. 모두 shown보다 뒤
  detections: DetectionData[]; // 짝을 못 찾은 탐지 결과, 받은 순서
  shown: Shown<I> | null;
  discarded: number; // 영상 폐기 수 (규칙 1~4, IF-03 폐기 수와 따로)
  latency: { atMono: number; ms: number }[]; // 결과와 함께 표시한 프레임의 (표시한 시각 − capture_ts), 벽시계
  noResultAtMono: number[]; // 결과 없이 표시한 시각
}

/** 상태와, 이 전이로 시작해야 할 디코드 (없으면 null) */
export interface Step<I> {
  state: VideoState<I>;
  decode: DecodeStart | null;
}

export function initialVideo<I>(): VideoState<I> {
  return {
    link: { kind: "CONNECTING" },
    nextOrder: 0,
    decoding: [],
    orphans: [],
    waiting: null,
    held: [],
    detections: [],
    shown: null,
    discarded: 0,
    latency: [],
    noResultAtMono: [],
  };
}

/** 상태가 가진 이미지 전부 (호출자가 빠진 것을 해제한다) */
export function imagesOf<I>(s: VideoState<I>): Set<I> {
  const out = new Set(s.held.map((h) => h.image));
  if (s.shown) out.add(s.shown.image);
  return out;
}

export function videoOpened<I>(s: VideoState<I>, t: Clocks): VideoState<I> {
  return { ...s, link: { kind: "OPEN", openedAtMono: t.mono, lastValidAtMono: null } };
}

/**
 * IF-04 연결이 닫힘: 그 연결의 보류·디코드 중·디코드 대기 프레임은 모두 버린다(디코드가 나중에 끝나면 결과는 버리고
 * 자리만 돌려받는다: orphans). 화면의 프레임(박스 포함)과 탐지 결과 목록은 그대로 둔다(결과는 IF-03에서 왔다)
 */
export function videoClosed<I>(s: VideoState<I>): VideoState<I> {
  const orphans = [...s.orphans, ...s.decoding.map((d) => d.order)];
  return { ...s, link: { kind: "DISCONNECTED" }, decoding: [], orphans, waiting: null, held: [] };
}

/** 영상 경로를 멈춤: 닫힘에 더해 화면의 프레임도 비운다(마지막 이미지까지 해제되도록) */
export function videoStopped<I>(s: VideoState<I>): VideoState<I> {
  return { ...videoClosed(s), shown: null };
}

/** 실제로 진행 중인 디코드 수 (이 연결 + 닫힌 연결에서 남은 것) */
const inFlight = <I>(s: VideoState<I>): number => s.decoding.length + s.orphans.length;

/**
 * IF-04 메시지 하나가 도착. 규칙 1~3에 걸리면 폐기 계수. 통과하면 디코드 중이 DECODING_MAX 미만일 때 디코드를 시작하고,
 * 가득이면 디코드 대기로 둔다(기다리던 프레임은 버림)
 */
export function frameArrived<I>(s: VideoState<I>, data: unknown): Step<I> {
  if (s.link.kind !== "OPEN") return { state: s, decode: null }; // 열린 연결의 메시지만 온다 (방어)
  const f = parseFrame(data);
  if (f === null) return { state: { ...s, discarded: s.discarded + 1 }, decode: null };
  const frame: Waiting = { order: s.nextOrder, frameId: f.frameId, captureTs: f.captureTs, jpeg: f.jpeg };
  const next = { ...s, nextOrder: s.nextOrder + 1 };
  if (inFlight(s) >= DECODING_MAX) return { state: { ...next, waiting: frame }, decode: null };
  return startDecode(next, frame);
}

function startDecode<I>(s: VideoState<I>, f: Waiting): Step<I> {
  const decoding = [...s.decoding, { order: f.order, frameId: f.frameId, captureTs: f.captureTs }];
  return { state: { ...s, decoding }, decode: { order: f.order, jpeg: f.jpeg } };
}

/**
 * 디코드가 끝남 (image: 성공이면 이미지, 실패면 null). 이 시각이 그 프레임을 받은 시각이다(ICD 8.2).
 * 닫힌 연결의 디코드면 결과와 관계없이 프레임은 버리고(폐기로 세지 않음) 자리만 돌려받는다.
 * 자리가 났으므로 디코드 대기 프레임을 시작한다
 */
export function frameDecoded<I>(s: VideoState<I>, order: number, image: I | null, t: Clocks): Step<I> {
  if (s.orphans.includes(order)) {
    const freed = { ...s, orphans: s.orphans.filter((o) => o !== order), waiting: null };
    return s.waiting ? startDecode(freed, s.waiting) : { state: freed, decode: null };
  }
  const d = s.decoding.find((x) => x.order === order);
  const link = s.link;
  if (!d || link.kind !== "OPEN") return { state: s, decode: null };
  const freed: VideoState<I> = { ...s, decoding: s.decoding.filter((x) => x !== d), waiting: null };
  const judged = image === null
    ? { ...freed, discarded: s.discarded + 1 }
    : received({ ...freed, link: { ...link, lastValidAtMono: t.mono } }, d, image, t);
  return s.waiting ? startDecode(judged, s.waiting) : { state: judged, decode: null };
}

/** 유효한 프레임을 받음 (s의 마지막 유효 수신 시각은 이미 갱신됨): 화면보다 앞이면 버림, 짝인 결과가 있으면 표시, 없으면 보류 */
function received<I>(valid: VideoState<I>, d: Decoding, image: I, t: Clocks): VideoState<I> {
  if (valid.shown && d.order < valid.shown.order) return valid; // 화면보다 앞: 버림
  const frame: Held<I> = { order: d.order, frameId: d.frameId, captureTs: d.captureTs, receivedAtMono: t.mono, image };
  const det = valid.detections.find((x) => sameFrame(frame, detKey(x)));
  if (det) return show(valid, frame, det, t);
  const held = [...valid.held, frame].sort((a, b) => a.order - b.order); // 디코드는 도착 순서와 다르게 끝날 수 있다
  return { ...valid, held: held.length > HELD_MAX ? held.slice(1) : held };
}

const detKey = (d: DetectionData): FrameKey => ({ frameId: d.frame_id, captureTs: d.capture_ts });

/**
 * IF-03에서 유효한 detection을 받음. 짝인 보류 프레임이 있으면 바로 함께 표시, 없으면 결과 목록에 넣는다
 * (넘으면 가장 먼저 받은 것을 버림). 이미 표시하거나 버린 프레임의 결과(늦은 결과)도 목록에 들어가지만 짝이 없어 그려지지 않는다
 */
export function detectionReceived<I>(s: VideoState<I>, det: DetectionData, t: Clocks): VideoState<I> {
  const frame = s.held.find((h) => sameFrame(h, detKey(det)));
  if (frame) return show(s, frame, det, t);
  const detections = [...s.detections, det];
  return { ...s, detections: detections.length > DETECTION_WAIT_MAX ? detections.slice(1) : detections };
}

/**
 * 보류 기한 판정 (50ms 이하 간격으로 부른다). 기한(받은 시각 + 0.5s)이 지난 보류 프레임 중 가장 뒤의 것을 박스 없이
 * 표시한다(앞의 것은 표시 규칙에 따라 버림). 바뀐 것이 없으면 같은 객체를 돌려준다
 */
export function videoTick<I>(s: VideoState<I>, t: Clocks): VideoState<I> {
  const expired = s.held.filter((h) => t.mono - h.receivedAtMono >= HOLD_MS);
  const last = expired.at(-1);
  return last ? show(s, last, null, t) : s;
}

/** 프레임 하나를 표시: 그보다 앞인 보류 프레임은 모두 버리고, 지연 표본(또는 결과 없이 표시)을 남긴다 */
function show<I>(s: VideoState<I>, f: Held<I>, det: DetectionData | null, t: Clocks): VideoState<I> {
  const recent = (atMono: number) => t.mono - atMono <= LATENCY_WINDOW_MS;
  return {
    ...s,
    shown: { order: f.order, frameId: f.frameId, captureTs: f.captureTs, image: f.image, detection: det },
    held: s.held.filter((h) => h.order > f.order),
    detections: det ? s.detections.filter((x) => x !== det) : s.detections,
    latency: det ? [...s.latency.filter((x) => recent(x.atMono)), { atMono: t.mono, ms: t.wall - det.capture_ts }] : s.latency,
    noResultAtMono: det ? s.noResultAtMono : [...s.noResultAtMono.filter(recent), t.mono],
  };
}

// ---- 화면 ----

export type VideoStatus = "CONNECTING" | "OK" | "NO_VIDEO" | "DISCONNECTED";

const STATUS_TEXT: Record<VideoStatus, string> = {
  CONNECTING: "영상 접속 중",
  OK: "영상 수신 중",
  NO_VIDEO: "영상 수신 없음",
  DISCONNECTED: "영상 연결 끊김",
};

/** 박스 하나. 위치·크기는 그 detection의 img_w·img_h에 대한 비율(0~1): 표시 크기를 곱하면 화면 좌표다 (ICD 8.3) */
export interface BoxView {
  cls: DetectionClass;
  conf: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxView(o: DetectedObject, d: DetectionData): BoxView {
  return { cls: o.class, conf: o.conf, x: o.x / d.img_w, y: o.y / d.img_h, w: o.w / d.img_w, h: o.h / d.img_h };
}

export interface VideoView<I> {
  status: VideoStatus;
  text: string;
  stale: boolean; // 화면의 프레임이 현재 영상이 아님 (연결 끊김, 영상 수신 없음)
  frame: { image: I; frameId: number; withResult: boolean; boxes: BoxView[] } | null;
  discarded: number;
}

export function videoStatus(link: VideoLink, monoNow: number): VideoStatus {
  switch (link.kind) {
    case "CONNECTING":
      return "CONNECTING";
    case "DISCONNECTED":
      return "DISCONNECTED";
    case "OPEN":
      return monoNow - (link.lastValidAtMono ?? link.openedAtMono) > NO_VIDEO_MS ? "NO_VIDEO" : "OK";
  }
}

export function videoView<I>(s: VideoState<I>, t: Clocks): VideoView<I> {
  const status = videoStatus(s.link, t.mono);
  const f = s.shown;
  const det = f?.detection ?? null;
  return {
    status,
    text: STATUS_TEXT[status],
    stale: status !== "OK",
    frame: f && { image: f.image, frameId: f.frameId, withResult: det !== null, boxes: det ? det.objects.map((o) => boxView(o, det)) : [] },
    discarded: s.discarded,
  };
}

/** 상태 패널의 지연 (REQ-PERF-002). 표본이 없으면 p50·p95는 null("—") */
export interface LatencyView {
  p50: number | null;
  p95: number | null;
  samples: number;
  noResult: number; // 같은 10초 동안 결과 없이 표시한 프레임 수
}

/** 최근접 순위 백분위: 오름차순 n개 중 ceil(p/100 × n)번째. 텔레메트리 지연 실측(e2e/telemetryLatency.mjs)도 같은 정의다 */
export function nearestRank(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(1, Math.ceil((p / 100) * sorted.length)) - 1]!;
}

export function latencyView<I>(s: VideoState<I>, t: Clocks): LatencyView {
  const recent = (atMono: number) => t.mono - atMono <= LATENCY_WINDOW_MS;
  const ms = s.latency.filter((x) => recent(x.atMono)).map((x) => Math.round(x.ms)).sort((a, b) => a - b);
  return { p50: nearestRank(ms, 50), p95: nearestRank(ms, 95), samples: ms.length, noResult: s.noResultAtMono.filter(recent).length };
}
