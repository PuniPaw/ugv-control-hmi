// 영상 경계 검증·매칭·보류·표시·지연 (if04/frame.ts, state/video.ts). describe 없음: it 제목이 STP의 시험 이름이다.
// 기대값은 ICD 8.2·8.3의 값을 그대로 적는다 (코드 상수를 가져오지 않는다: 상수가 틀리면 시험이 잡아야 한다).
import { expect, it } from "vitest";
import type { DetectedObject, DetectionData } from "../src/if03/messages";
import { parseIf03 } from "../src/if03/messages";
import { parseFrame } from "../src/if04/frame";
import * as V from "../src/state/video";
import { frameArrived, imagesOf, initialVideo, videoClosed, type VideoState } from "../src/state/video";

const HOLD = 500; // ICD 8.3 최대 보류
const NO_VIDEO = 1000; // ICD 8.3 영상 수신 없음
const WINDOW = 10_000; // ICD 8.3 지연 창

/** IF-04 메시지 (ICD 8.2): frame_id u32 BE, capture_ts u64 BE, JPEG(기본은 SOI로 시작하는 jpegLen 바이트) */
function frameBytes(frameId: number, captureTs: bigint | number, jpegLen = 4, soi = true): ArrayBuffer {
  const b = new ArrayBuffer(12 + jpegLen);
  const v = new DataView(b);
  v.setUint32(0, frameId);
  v.setBigUint64(4, BigInt(captureTs));
  if (soi) {
    v.setUint8(12, 0xff);
    v.setUint8(13, 0xd8);
  }
  return b;
}

const obj = (x: number, y: number, w: number, h: number): DetectedObject => ({ class: "PERSON", conf: 0.9, x, y, w, h });
const det = (frame_id: number, capture_ts: number, objects: DetectedObject[] = [obj(64, 48, 128, 96)]): DetectionData => ({
  frame_id, capture_ts, img_w: 640, img_h: 480, objects,
});

type S = VideoState<string>;
// 시각 하나로 두 시계를 같이 준다 (벽시계와 단조 시계가 다른 경우는 따로 시험한다)
const T = (t: number) => ({ wall: t, mono: t });
const videoOpened = (s: S, t: number) => V.videoOpened(s, T(t));
const frameDecoded = (s: S, order: number, image: string | null, t: number) => V.frameDecoded(s, order, image, T(t)).state;
const detectionReceived = (s: S, d: DetectionData, t: number) => V.detectionReceived(s, d, T(t));
const videoTick = (s: S, t: number) => V.videoTick(s, T(t));
const videoView = (s: S, t: number) => V.videoView(s, T(t));
const latencyView = (s: S, t: number) => V.latencyView(s, T(t));
const opened = (at = 0): S => videoOpened(initialVideo<string>(), at);
/** 도착만 (디코드 시작). 디코드할 order를 돌려준다 */
function arrive(s: S, id: number, ts: number): [S, number] {
  const r = frameArrived(s, frameBytes(id, ts));
  return [r.state, r.decode!.order];
}
/** 도착하고 at에 디코드가 끝남 (유효한 프레임을 at에 받음) */
function receive(s: S, id: number, ts: number, at: number): S {
  const [a, order] = arrive(s, id, ts);
  return frameDecoded(a, order, `img${id}@${ts}`, at);
}
const shownId = (s: S) => s.shown?.frameId ?? null;
const heldIds = (s: S) => s.held.map((h) => h.frameId);

it("REQ_HMI_008 IF-04 messages breaking rules 1 to 3 are discarded and counted without decoding", () => {
  let s = opened();
  const bad: unknown[] = [
    "text frame", // 규칙 1
    frameBytes(1, 1, 3), // 규칙 2: 15 바이트
    frameBytes(1, 1, 1_048_576 - 12 + 1), // 규칙 2: 1 MiB 초과
    frameBytes(1, 1, 4, false), // 규칙 3: SOI 아님
  ];
  for (const b of bad) {
    const r = frameArrived(s, b);
    expect(r.decode).toBeNull();
    s = r.state;
  }
  expect(videoView(s, 0).discarded).toBe(4);
  // 경계값: 16 바이트와 정확히 1 MiB는 디코드한다
  for (const len of [4, 1_048_576 - 12]) expect(frameArrived(s, frameBytes(2, 2, len)).decode).not.toBeNull();
  expect(s.decoding).toEqual([]); // 폐기한 메시지는 어떤 판정에도 들어가지 않는다
});

it("REQ_HMI_008 capture_ts becomes the same double as the IF-03 JSON value", () => {
  for (const u64 of ["0", "1794729600123", "9007199254740993", "18446744073709551615", "12345678901234567890"]) {
    const f = parseFrame(frameBytes(7, BigInt(u64)))!;
    const json = parseIf03(`{"type":"detection","ts":0,"data":{"frame_id":7,"capture_ts":${u64},"img_w":1,"img_h":1,"objects":[]}}`);
    expect(json?.type).toBe("detection");
    expect(f.captureTs).toBe(json?.type === "detection" ? json.data.capture_ts : NaN);
  }
  expect(parseFrame(frameBytes(0xffffffff, 1))!.frameId).toBe(0xffffffff);
});

it("REQ_HMI_008 a frame that fails to decode is discarded and counted and is not a received frame", () => {
  let s = opened(0);
  const [a, order] = arrive(s, 1, 100);
  s = frameDecoded(a, order, null, 300); // 규칙 4: 디코드가 실패로 끝난 때 센다
  expect(videoView(s, 300).discarded).toBe(1);
  expect(s.held).toEqual([]);
  // 디코드되지 않는 메시지만 오면 유효한 프레임이 없다: 연결 시각부터 1.0초 넘으면 영상 수신 없음
  expect(videoView(s, NO_VIDEO).status).toBe("OK");
  expect(videoView(s, NO_VIDEO + 1).status).toBe("NO_VIDEO");
});

it("REQ_HMI_008 no valid frame for over 1.0s shows no video and dims the last frame", () => {
  expect(videoView(initialVideo<string>(), 0)).toMatchObject({ status: "CONNECTING", stale: true, frame: null });
  let s = receive(opened(0), 1, 1, 200);
  s = videoTick(s, 200 + HOLD); // 결과 없이 표시
  expect(videoView(s, 200 + NO_VIDEO)).toMatchObject({ status: "OK", text: "영상 수신 중", stale: false });
  expect(videoView(s, 200 + NO_VIDEO + 1)).toMatchObject({ status: "NO_VIDEO", text: "영상 수신 없음", stale: true });
  expect(videoView(s, 200 + NO_VIDEO + 1).frame?.frameId).toBe(1); // 마지막 프레임은 흐리게 남는다
  s = receive(s, 2, 2, 1500);
  expect(videoView(s, 1500).status).toBe("OK");
});

it("REQ_HMI_008 a closed connection shows disconnected and drops its held and decoding frames", () => {
  let s = opened(0);
  s = receive(s, 1, 1, 10);
  s = detectionReceived(s, det(1, 1), 20); // 1 표시
  s = receive(s, 2, 2, 110); // 보류
  const [a, order3] = arrive(s, 3, 3); // 디코드 중
  s = detectionReceived(a, det(9, 9), 120); // 짝 없는 결과
  s = videoClosed(s);
  expect(videoView(s, 130)).toMatchObject({ status: "DISCONNECTED", text: "영상 연결 끊김", stale: true });
  expect(videoView(s, 130).frame?.frameId).toBe(1); // 마지막 프레임(박스 포함)은 흐리게 남는다
  expect(videoView(s, 130).frame?.boxes.length).toBe(1);
  expect(s.held).toEqual([]);
  // 닫힌 연결의 디코드가 나중에 끝나도(성공·실패 모두) 버림: 표시도 폐기 계수도 없고, 자리만 돌려받는다
  for (const image of ["late", null]) {
    const after = frameDecoded(s, order3, image, 140);
    expect(after).toEqual({ ...s, orphans: [] });
    expect(frameDecoded(after, order3, image, 150)).toBe(after); // 두 번 끝나지 않는다
  }
  // 탐지 결과 목록은 그대로: 다시 연결해 그 프레임이 오면 짝이 된다
  s = receive(videoOpened(s, 1000), 9, 9, 1100);
  expect(shownId(s)).toBe(9);
  expect(s.shown?.detection?.frame_id).toBe(9);
  expect(videoView(s, 1100).discarded).toBe(0);
});

it("REQ_AI_001 a result is paired only with the frame whose frame_id and capture_ts are both equal", () => {
  let s = opened(0);
  s = detectionReceived(s, det(5, 1000), 0); // 앞 실행의 frame_id 5
  s = detectionReceived(s, det(6, 2000), 0); // capture_ts만 같은 다른 프레임
  s = receive(s, 5, 2000, 100); // DET 재시작 뒤 frame_id 5, capture_ts 2000
  expect(s.shown).toBeNull(); // 짝 없음: 보류
  expect(heldIds(s)).toEqual([5]);
  s = detectionReceived(s, det(5, 2000, [obj(0, 0, 10, 10), obj(1, 1, 2, 2)]), 150);
  expect(s.shown?.detection).toEqual(det(5, 2000, [obj(0, 0, 10, 10), obj(1, 1, 2, 2)]));
  expect(videoView(s, 150).frame).toMatchObject({ frameId: 5, withResult: true });
  expect(videoView(s, 150).frame?.boxes.length).toBe(2);
});

it("REQ_AI_001 box coordinates are proportional to the displayed size against the detection img_w and img_h", () => {
  let s = opened(0);
  s = detectionReceived(s, { frame_id: 1, capture_ts: 1, img_w: 640, img_h: 480, objects: [obj(64, 48, 320, 240)] }, 0);
  s = receive(s, 1, 1, 10);
  const b = videoView(s, 10).frame!.boxes[0]!;
  // 320 × 240으로 표시하면 x·w에 320/640, y·h에 240/480을 곱한 값 (ICD 8.3)
  const [dw, dh] = [320, 240];
  expect([b.x * dw, b.y * dh, b.w * dw, b.h * dh]).toEqual([32, 24, 160, 120]);
  // JPEG 실제 크기가 달라도 그 detection의 img_w·img_h 기준 비율이다
  s = detectionReceived(s, { frame_id: 2, capture_ts: 2, img_w: 100, img_h: 50, objects: [obj(10, 5, 50, 25)] }, 20);
  s = receive(s, 2, 2, 30);
  const c = videoView(s, 30).frame!.boxes[0]!;
  expect([c.x, c.y, c.w, c.h, c.cls, c.conf]).toEqual([0.1, 0.1, 0.5, 0.5, "PERSON", 0.9]);
});

it("REQ_AI_002 a frame is held up to 0.5s for its result and then shown without boxes", () => {
  let s = receive(opened(0), 1, 1, 1000);
  expect(videoTick(s, 1000 + HOLD - 1)).toBe(s); // 기한 전: 그대로
  expect(s.shown).toBeNull();
  s = videoTick(s, 1000 + HOLD);
  expect(videoView(s, 1000 + HOLD).frame).toMatchObject({ frameId: 1, withResult: false, boxes: [] });
  // 표시한 뒤에 온 그 프레임의 결과(늦은 결과)는 그리지 않는다
  const late = detectionReceived(s, det(1, 1), 1000 + HOLD + 10);
  expect(late.shown).toEqual(s.shown);
  // 기한 안에 결과가 오면 그 시각에 박스와 함께
  let t = receive(opened(0), 2, 2, 1000);
  t = detectionReceived(t, det(2, 2), 1000 + HOLD - 1);
  expect(videoView(t, 1000 + HOLD - 1).frame).toMatchObject({ frameId: 2, withResult: true });
});

it("REQ_AI_002 a result received before the frame shows the frame as soon as it is decoded", () => {
  let s = detectionReceived(opened(0), det(1, 1), 0);
  const [a, order] = arrive(s, 1, 1);
  expect(a.shown).toBeNull(); // 디코드 중에는 아직 받지 않은 프레임
  s = frameDecoded(a, order, "img", 40);
  expect(videoView(s, 40).frame).toMatchObject({ image: "img", withResult: true });
  expect(s.detections).toEqual([]); // 짝을 찾은 결과는 목록에서 빠진다
});

it("REQ_AI_002 showing a frame drops earlier held frames and the screen never goes back", () => {
  let s = opened(0);
  s = receive(s, 1, 1, 0);
  s = receive(s, 2, 2, 100);
  s = receive(s, 3, 3, 200);
  s = detectionReceived(s, det(2, 2), 250); // 1의 결과는 유실: 2가 짝을 찾으면 0.5초를 기다리지 않고 넘어간다
  expect(shownId(s)).toBe(2);
  expect(heldIds(s)).toEqual([3]); // 앞인 1은 버림
  s = detectionReceived(s, det(1, 1), 260); // 버린 프레임의 결과: 그리지 않는다
  expect(shownId(s)).toBe(2);
  // 디코드가 늦게 끝난 앞 프레임은 화면보다 앞이므로 버린다 (도착 순서로 판정, frame_id 아님)
  const [a4, o4] = arrive(s, 4, 4);
  const [a5, o5] = arrive(a4, 5, 5);
  s = frameDecoded(a5, o5, "img5", 300);
  s = detectionReceived(s, det(5, 5), 310);
  expect(shownId(s)).toBe(5);
  s = detectionReceived(s, det(4, 4), 320);
  s = frameDecoded(s, o4, "img4", 330);
  expect(shownId(s)).toBe(5);
  expect(heldIds(s)).toEqual([]);
  expect(videoView(s, 330).discarded).toBe(0); // 버림은 폐기가 아니다
});

it("REQ_AI_002 when several held frames pass the deadline only the latest is shown", () => {
  let s = opened(0);
  s = receive(s, 1, 1, 0);
  s = receive(s, 2, 2, 100);
  s = receive(s, 3, 3, 900);
  s = videoTick(s, 600); // 1·2 모두 기한이 지남 (같은 판정)
  expect(shownId(s)).toBe(2);
  expect(heldIds(s)).toEqual([3]);
  expect(latencyView(s, 600).noResult).toBe(1); // 버린 1은 결과 없이 표시한 수에 넣지 않는다
});

it("REQ_AI_002 the result list keeps 32 and held frames 8, dropping the earliest", () => {
  let s = opened(0);
  for (let i = 0; i < 33; i++) s = detectionReceived(s, det(100 + i, 100 + i), i);
  expect(s.detections.map((d) => d.frame_id)).toEqual(Array.from({ length: 32 }, (_, i) => 101 + i)); // 가장 먼저 받은 100을 버림
  for (let i = 0; i < 9; i++) s = receive(s, i, i, 10 + i);
  expect(heldIds(s)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // 순서상 가장 앞인 0을 버림
  expect(videoView(s, 31).discarded).toBe(0);
});

it("REQ_AI_002 with two decodes in flight a new frame waits as the only latest one and starts when a decode ends", () => {
  // ICD 8.3 (v0.21): 디코드 중 2개면 새 디코드를 시작하지 않고 디코드 대기는 가장 최근 1개. 시작한 디코드는 버리지 않는다
  let s = opened(0);
  const starts: number[] = [];
  const arriveStep = (id: number) => {
    const r = frameArrived(s, frameBytes(id, id));
    s = r.state;
    if (r.decode) starts.push(r.decode.order);
    return r.decode;
  };
  const o50 = arriveStep(50)!.order;
  const o51 = arriveStep(51)!.order;
  expect(arriveStep(52)).toBeNull(); // 디코드 중 2개: 대기
  expect(arriveStep(53)).toBeNull(); // 52는 버림(디코드하지 않음), 53이 대기
  expect(s.decoding.map((d) => d.frameId)).toEqual([50, 51]);
  expect(starts.length).toBe(2);
  // 대기가 있을 때 연결이 닫히면 대기도 버리고, 늦게 끝난 디코드는 아무것도 시작하지 않는다
  const closed = videoClosed(s);
  expect(closed.waiting).toBeNull();
  expect(V.frameDecoded(closed, o50, "late", T(300)).decode).toBeNull();
  let r = V.frameDecoded(s, o50, "img50", T(300)); // 하나 끝남 → 대기 53 시작
  expect(r.decode).not.toBeNull();
  const o53 = r.decode!.order;
  s = r.state;
  expect(s.decoding.map((d) => d.frameId)).toEqual([51, 53]);
  expect(s.waiting).toBeNull();
  r = V.frameDecoded(s, o51, null, T(400)); // 실패해도 자리가 난다 (대기가 없으니 시작할 것은 없음)
  expect(r.decode).toBeNull();
  s = V.frameDecoded(r.state, o53, "img53", T(500)).state;
  expect(heldIds(s)).toEqual([50, 53]);
  expect(videoView(s, 500).discarded).toBe(1); // 디코드 실패 51만. 대기에서 버린 52는 세지 않는다
});

it("REQ_AI_002 decodes still running from a closed connection count toward the limit of two until they end", () => {
  // 브라우저 디코드는 연결이 닫혀도 끝날 때까지 돈다: 재접속 뒤에도 실제 진행 중인 디코드는 2개까지 (2차 리뷰 지적 2)
  let s = opened(0);
  const [a, o1] = arrive(s, 1, 1);
  const [b, o2] = arrive(a, 2, 2);
  s = V.videoOpened(videoClosed(b), T(1000)); // 1·2 디코드 중에 끊김 → 재접속
  let r = frameArrived(s, frameBytes(3, 3));
  expect(r.decode).toBeNull(); // 닫힌 연결의 디코드 2개가 아직 돈다: 대기
  r = V.frameDecoded(r.state, o1, "late1", T(1200)); // 하나 끝남 → 대기 3 시작
  expect(r.decode).not.toBeNull();
  const o3 = r.decode!.order;
  r = frameArrived(r.state, frameBytes(4, 4));
  expect(r.decode).toBeNull(); // 진행 중: 닫힌 연결의 2 + 새 연결의 3
  r = V.frameDecoded(r.state, o2, null, T(1300)); // 닫힌 연결의 실패: 폐기로 세지 않고 자리만
  expect(r.state.discarded).toBe(0);
  expect(r.decode).not.toBeNull(); // 대기 4 시작
  s = V.frameDecoded(r.state, o3, "img3", T(1400)).state;
  expect(heldIds(s)).toEqual([3]);
  expect(imagesOf(s).has("late1")).toBe(false); // 닫힌 연결의 결과는 상태에 들어가지 않는다 (호출자가 해제)
});

it("REQ_AI_002 the hold deadline and no-video follow the monotonic clock, while latency uses the wall clock", () => {
  // 벽시계가 뒤로 1시간 보정되어도 기한·영상 수신 없음은 경과 시간(단조 시계)으로 판정한다
  let s = V.videoOpened(initialVideo<string>(), { wall: 5_000_000, mono: 0 });
  const r = frameArrived(s, frameBytes(1, 4_999_900));
  s = V.frameDecoded(r.state, r.decode!.order, "img1", { wall: 5_000_000, mono: 100 }).state;
  s = V.videoTick(s, { wall: 5_000_000 - 3_600_000, mono: 100 + HOLD });
  expect(V.videoView(s, { wall: 0, mono: 100 + HOLD }).frame?.frameId).toBe(1);
  expect(V.videoView(s, { wall: 9e12, mono: 100 + NO_VIDEO }).status).toBe("OK");
  expect(V.videoView(s, { wall: 0, mono: 100 + NO_VIDEO + 1 }).status).toBe("NO_VIDEO");
  // 지연 표본 = 표시한 벽시계 − capture_ts
  let t = V.detectionReceived(initialVideo<string>(), det(2, 4_999_900), { wall: 5_000_000, mono: 0 });
  t = V.videoOpened(t, { wall: 5_000_000, mono: 0 });
  const r2 = frameArrived(t, frameBytes(2, 4_999_900));
  t = V.frameDecoded(r2.state, r2.decode!.order, "img2", { wall: 5_000_040, mono: 7 }).state;
  expect(V.latencyView(t, { wall: 0, mono: 7 })).toMatchObject({ p50: 140, samples: 1 });
});

it("REQ_AI_002 frames of a new connection come after the shown frame of the previous one", () => {
  let s = receive(opened(0), 100, 1000, 10);
  s = videoTick(s, 10 + HOLD);
  expect(shownId(s)).toBe(100);
  s = videoOpened(videoClosed(s), 2000); // DET 재시작: frame_id 0부터
  s = receive(s, 0, 3000, 2100);
  s = detectionReceived(s, det(0, 3000), 2150);
  expect(shownId(s)).toBe(0);
});

it("REQ_PERF_002 latency p50 and p95 by nearest rank over the last 10s with the sample count and frames shown without results", () => {
  let s = opened(0);
  expect(latencyView(s, 0)).toEqual({ p50: null, p95: null, samples: 0, noResult: 0 });
  // 지연 표본 = 표시한 시각 − capture_ts. 프레임 i: capture_ts 1000·i, 결과와 함께 1000·i + 10·(i+1)에 표시 → 지연 10·(i+1)
  for (let i = 1; i <= 20; i++) {
    s = detectionReceived(s, det(i, 1000 * i), 1000 * i);
    s = receive(s, i, 1000 * i, 1000 * i + 10 * (i + 1)); // 디코드 완료 시각이 표시 시각 (디코드 시간 포함)
  }
  s = receive(s, 21, 20_500, 20_600);
  s = videoTick(s, 20_600 + HOLD); // 결과 없이 표시 1
  const now = 21_200;
  // 최근 10초(now − 표시 시각 ≤ 10000): i = 12..20 → 지연 130..210 (9개)
  const v = latencyView(s, now);
  expect(v).toEqual({ p50: 170, p95: 210, samples: 9, noResult: 1 });
  // 창 경계: i = 12는 12130에 표시. 정확히 10초 뒤까지 들어가고 그 뒤 1ms에 빠진다
  expect(latencyView(s, 12_130 + WINDOW).samples).toBe(9);
  expect(latencyView(s, 12_130 + WINDOW + 1)).toEqual({ samples: 8, p50: 170, p95: 210, noResult: 1 });
  expect(latencyView(s, 20_600 + HOLD + WINDOW + 1)).toEqual({ p50: null, p95: null, samples: 0, noResult: 0 });
});

it("REQ_HMI_008 only images still held or shown are kept", () => {
  let s = opened(0);
  s = receive(s, 1, 1, 0);
  s = receive(s, 2, 2, 10);
  expect([...imagesOf(s)]).toEqual(["img1@1", "img2@2"]);
  s = detectionReceived(s, det(2, 2), 20);
  expect([...imagesOf(s)]).toEqual(["img2@2"]); // 버린 1은 빠진다 → 호출자가 해제
});
