// 영상 프레임과 탐지 결과의 매칭·보류·표시, 영상 상태, 지연 측정 (ICD 8.2·8.3, REQ-AI-001·002, REQ-HMI-008,
// REQ-PERF-002). 순수 함수: 시각(HMI 벽시계 ms)은 인자이고 디코드는 호출자가 한다.
//
// 프레임 하나의 수명:
//   도착(frameArrived, 규칙 1~3 통과) → 디코드 중(decoding, 최대 2)
//   → 디코드 끝(frameDecoded): 실패면 폐기 계수(규칙 4), 성공이면 "유효한 프레임"을 이 시각에 받음
//   → 짝인 탐지 결과가 있으면 바로 표시, 없으면 보류(held, 최대 8, 기한 받은 시각 + 0.5s)
//   → 탐지 결과가 오면(detectionReceived) 표시, 기한이 지나면(videoTick) 박스 없이 표시
// 표시하지 않고 치우는 것은 "버림"이다(폐기가 아님: 어떤 계수에도 들어가지 않는다).
//
// 프레임의 앞뒤는 도착 순서 `order`(모든 연결에 걸쳐 하나씩 늘어나는 번호)로 정한다. 그래서 새 연결의 프레임은
// 앞 연결의 어느 프레임보다도 뒤다. frame_id는 순서에 쓰지 않는다(DET 재시작·순환).
//
// 이미지 타입 I는 정하지 않는다(브라우저는 ImageBitmap, 시험은 아무 값). 상태에서 빠진 이미지의 해제는
// 호출자가 imagesOf()로 비교해 한다(app/hmiController.ts).

import type { DetectedObject, DetectionClass, DetectionData } from "../if03/messages";
import { parseFrame, sameFrame, type FrameKey } from "../if04/frame";

// ICD 8.3
export const DETECTION_WAIT_MAX = 32; // 짝을 못 찾은 탐지 결과 (10Hz로 3.2초)
export const HELD_MAX = 8; // 보류 프레임 (0.5초는 10fps로 5개)
export const DECODING_MAX = 2; // 디코드 중인 프레임
export const HOLD_MS = 500; // 결과를 기다리는 최대 시간
export const NO_VIDEO_MS = 1000; // 유효한 프레임이 이만큼 넘게 없으면 "영상 수신 없음"
export const LATENCY_WINDOW_MS = 10_000; // 지연 표본 창 (표시한 시각 기준)

interface Decoding extends FrameKey {
  order: number;
}

interface Held<I> extends FrameKey {
  order: number;
  receivedAt: number; // 디코드가 끝난 시각 (ICD 8.2 "받은 시각")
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
 * 처음 접속 중(한 번도 닫히지 않음)만 CONNECTING이다
 */
export type VideoLink =
  | { kind: "CONNECTING" }
  | { kind: "OPEN"; openedAt: number; lastValidAt: number | null }
  | { kind: "DISCONNECTED" };

export interface VideoState<I> {
  link: VideoLink;
  nextOrder: number;
  decoding: Decoding[]; // 도착 순서
  held: Held<I>[]; // 도착 순서. 모두 shown보다 뒤
  detections: DetectionData[]; // 짝을 못 찾은 탐지 결과, 받은 순서
  shown: Shown<I> | null;
  discarded: number; // 영상 폐기 수 (규칙 1~4, IF-03 폐기 수와 따로)
  latency: { at: number; ms: number }[]; // 결과와 함께 표시한 프레임의 (표시한 시각 − capture_ts)
  noResultAt: number[]; // 결과 없이 표시한 시각
}

export function initialVideo<I>(): VideoState<I> {
  return {
    link: { kind: "CONNECTING" },
    nextOrder: 0,
    decoding: [],
    held: [],
    detections: [],
    shown: null,
    discarded: 0,
    latency: [],
    noResultAt: [],
  };
}

/** 상태가 가진 이미지 전부 (호출자가 빠진 것을 해제한다) */
export function imagesOf<I>(s: VideoState<I>): Set<I> {
  const out = new Set(s.held.map((h) => h.image));
  if (s.shown) out.add(s.shown.image);
  return out;
}

export function videoOpened<I>(s: VideoState<I>, at: number): VideoState<I> {
  return { ...s, link: { kind: "OPEN", openedAt: at, lastValidAt: null } };
}

/**
 * IF-04 연결이 닫힘: 그 연결의 보류·디코드 중 프레임은 모두 버린다(디코드가 나중에 끝나도 frameDecoded가 무시).
 * 화면의 프레임(박스 포함)과 탐지 결과 목록은 그대로 둔다(결과는 IF-03에서 왔다)
 */
export function videoClosed<I>(s: VideoState<I>): VideoState<I> {
  return { ...s, link: { kind: "DISCONNECTED" }, decoding: [], held: [] };
}

/**
 * IF-04 메시지 하나가 도착. 규칙 1~3에 걸리면 폐기 계수. 통과하면 디코드 중에 넣고 디코드할 것을 돌려준다
 * (디코드 중이 DECODING_MAX를 넘으면 가장 앞의 것을 버린다)
 */
export function frameArrived<I>(
  s: VideoState<I>, data: unknown,
): { state: VideoState<I>; decode: { order: number; jpeg: Uint8Array<ArrayBuffer> } | null } {
  if (s.link.kind !== "OPEN") return { state: s, decode: null }; // 열린 연결의 메시지만 온다 (방어)
  const f = parseFrame(data);
  if (f === null) return { state: { ...s, discarded: s.discarded + 1 }, decode: null };
  const order = s.nextOrder;
  const decoding = [...s.decoding, { order, frameId: f.frameId, captureTs: f.captureTs }].slice(-DECODING_MAX);
  return { state: { ...s, nextOrder: order + 1, decoding }, decode: { order, jpeg: f.jpeg } };
}

/**
 * 디코드가 끝남 (image: 성공이면 이미지, 실패면 null). at이 그 프레임을 받은 시각이다(ICD 8.2).
 * 이미 버린 프레임(연결 닫힘, 디코드 중 상한)이면 결과와 관계없이 아무것도 바꾸지 않는다
 */
export function frameDecoded<I>(s: VideoState<I>, order: number, image: I | null, at: number): VideoState<I> {
  const d = s.decoding.find((x) => x.order === order);
  if (!d || s.link.kind !== "OPEN") return s;
  const decoding = s.decoding.filter((x) => x !== d);
  if (image === null) return { ...s, decoding, discarded: s.discarded + 1 }; // 규칙 4
  const valid = { ...s, decoding, link: { ...s.link, lastValidAt: at } };
  if (s.shown && order < s.shown.order) return valid; // 화면보다 앞: 버림
  const frame: Held<I> = { order, frameId: d.frameId, captureTs: d.captureTs, receivedAt: at, image };
  const det = s.detections.find((x) => sameFrame(frame, detKey(x)));
  if (det) return show(valid, frame, det, at);
  const held = [...valid.held, frame].sort((a, b) => a.order - b.order); // 디코드는 도착 순서와 다르게 끝날 수 있다
  return { ...valid, held: held.length > HELD_MAX ? held.slice(1) : held };
}

const detKey = (d: DetectionData): FrameKey => ({ frameId: d.frame_id, captureTs: d.capture_ts });

/**
 * IF-03에서 유효한 detection을 받음. 짝인 보류 프레임이 있으면 바로 함께 표시, 없으면 결과 목록에 넣는다
 * (넘으면 가장 먼저 받은 것을 버림). 이미 표시하거나 버린 프레임의 결과(늦은 결과)도 목록에 들어가지만 짝이 없어 그려지지 않는다
 */
export function detectionReceived<I>(s: VideoState<I>, det: DetectionData, at: number): VideoState<I> {
  const frame = s.held.find((h) => sameFrame(h, detKey(det)));
  if (frame) return show(s, frame, det, at);
  const detections = [...s.detections, det];
  return { ...s, detections: detections.length > DETECTION_WAIT_MAX ? detections.slice(1) : detections };
}

/**
 * 보류 기한 판정 (50ms 이하 간격으로 부른다). 기한(받은 시각 + 0.5s)이 지난 보류 프레임 중 가장 뒤의 것을 박스 없이
 * 표시한다(앞의 것은 표시 규칙에 따라 버림). 바뀐 것이 없으면 같은 객체를 돌려준다
 */
export function videoTick<I>(s: VideoState<I>, at: number): VideoState<I> {
  const expired = s.held.filter((h) => at - h.receivedAt >= HOLD_MS);
  const last = expired.at(-1);
  return last ? show(s, last, null, at) : s;
}

/** 프레임 하나를 표시: 그보다 앞인 보류 프레임은 모두 버리고, 지연 표본(또는 결과 없이 표시)을 남긴다 */
function show<I>(s: VideoState<I>, f: Held<I>, det: DetectionData | null, at: number): VideoState<I> {
  const recent = (t: number) => at - t <= LATENCY_WINDOW_MS;
  return {
    ...s,
    shown: { order: f.order, frameId: f.frameId, captureTs: f.captureTs, image: f.image, detection: det },
    held: s.held.filter((h) => h.order > f.order),
    detections: det ? s.detections.filter((x) => x !== det) : s.detections,
    latency: det ? [...s.latency.filter((x) => recent(x.at)), { at, ms: at - det.capture_ts }] : s.latency,
    noResultAt: det ? s.noResultAt : [...s.noResultAt.filter(recent), at],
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

export function videoStatus(link: VideoLink, now: number): VideoStatus {
  switch (link.kind) {
    case "CONNECTING":
      return "CONNECTING";
    case "DISCONNECTED":
      return "DISCONNECTED";
    case "OPEN":
      return now - (link.lastValidAt ?? link.openedAt) > NO_VIDEO_MS ? "NO_VIDEO" : "OK";
  }
}

export function videoView<I>(s: VideoState<I>, now: number): VideoView<I> {
  const status = videoStatus(s.link, now);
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

/** 최근접 순위 백분위: 오름차순 n개 중 ceil(p/100 × n)번째 */
export function nearestRank(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(1, Math.ceil((p / 100) * sorted.length)) - 1]!;
}

export function latencyView<I>(s: VideoState<I>, now: number): LatencyView {
  const recent = (t: number) => now - t <= LATENCY_WINDOW_MS;
  const ms = s.latency.filter((x) => recent(x.at)).map((x) => Math.round(x.ms)).sort((a, b) => a - b);
  return { p50: nearestRank(ms, 50), p95: nearestRank(ms, 95), samples: ms.length, noResult: s.noResultAt.filter(recent).length };
}
