// HmiController의 영상 경로: IF-04 가짜 소켓 + IF-03 가짜 소켓 + 가짜 디코드·시계. describe 없음.
// 기대값은 ICD 8.1~8.3, SRS 표 3-1의 값을 그대로 적는다.
import { expect, it } from "vitest";
import { HmiController, type View } from "../src/app/hmiController";
import { FakeSocket } from "./fakeSocket";

const GW_URL = "ws://gw/ws";
const VIDEO_URL = "ws://det:8081/video";

function frameBytes(frameId: number, captureTs: number, jpeg: number[] = [0xff, 0xd8, 0xff, 0xd9]): ArrayBuffer {
  const b = new ArrayBuffer(12 + jpeg.length);
  const v = new DataView(b);
  v.setUint32(0, frameId);
  v.setBigUint64(4, BigInt(captureTs));
  jpeg.forEach((x, i) => v.setUint8(12 + i, x));
  return b;
}
const detectionText = (frame_id: number, capture_ts: number, cls = "PERSON") =>
  JSON.stringify({
    type: "detection", ts: 0,
    data: { frame_id, capture_ts, img_w: 640, img_h: 480, objects: [{ class: cls, conf: 0.8, x: 10, y: 20, w: 30, h: 40 }] },
  });
const detectorLink = (state: string) =>
  JSON.stringify({ type: "link_status", ts: 0, data: { source: "DETECTOR", state, last_rx_ts: state === "LOST" ? null : 0 } });

interface Img { id: string }
const flush = () => new Promise((r) => setTimeout(r, 0));
interface Timer { fn: () => void; ms: number; done: boolean; url: string }

/**
 * 두 연결(GW·영상)이 같은 setTimer를 쓰므로 타이머마다 어느 연결이 걸었는지 적는다(등록 순서에 기대지 않음).
 * 연결이 타이머를 거는 때는 소켓을 연 직후와 소켓 사건·타이머 발화 처리 중뿐이므로, 그때의 연결을 current로 둔다
 */
/** throwingDecodes: 동기로 throw할 decode 호출 번호(0부터) */
function harness(throwingDecodes: number[] = []) {
  let wall = 1_000_000; // 벽시계 (시험마다 단조 시계와 따로 움직일 수 있다)
  let mono = 0;
  let current = "";
  const sockets: Record<string, FakeSocket[]> = { [GW_URL]: [], [VIDEO_URL]: [] };
  const timers: Timer[] = [];
  const decodes: Array<{ bytes: number[]; startedAt: number; ok: (img: Img) => void; fail: () => void; settled: boolean }> = [];
  const released: string[] = [];
  let last: View<Img> | null = null;
  let calls = 0;
  const c = new HmiController<Img>(
    GW_URL,
    {
      now: () => wall,
      monotonic: () => mono,
      newReqId: () => "r",
      openSocket: (url) => {
        current = url;
        const s = new FakeSocket();
        const tag = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
          current = url;
          f(...a);
        };
        s.open = tag(s.open.bind(s));
        s.drop = tag(s.drop.bind(s));
        s.deliver = tag(s.deliver.bind(s));
        sockets[url]!.push(s);
        return s;
      },
      setTimer: (fn, ms) => {
        const t: Timer = { fn, ms, done: false, url: current };
        timers.push(t);
        return t;
      },
      clearTimer: (h) => ((h as Timer).done = true),
      video: {
        url: VIDEO_URL,
        decode: (jpeg) => {
          if (throwingDecodes.includes(calls++)) throw new Error("sync decode failure");
          return new Promise<Img>((ok, fail) => {
            const d = { bytes: [...jpeg], startedAt: mono, settled: false, ok: (img: Img) => ((d.settled = true), ok(img)), fail: () => ((d.settled = true), fail(new Error("decode"))) };
            decodes.push(d);
          });
        },
        release: (img) => released.push(img.id),
      },
    },
    (v) => (last = v),
  );
  const video = () => sockets[VIDEO_URL]!.at(-1)!;
  const gw = () => sockets[GW_URL]!.at(-1)!;
  /** 그 연결이 건 타이머 중 아직 살아 있는 것 (연결마다 한 번에 하나) */
  const pending = (url: string) => {
    const live = timers.filter((t) => !t.done && t.url === url);
    expect(live.length).toBe(1);
    return live[0]!;
  };
  return {
    c, sockets, timers, decodes, released, video, gw, pending,
    fire: (t: Timer) => {
      current = t.url;
      t.done = true;
      t.fn();
    },
    view: () => last ?? c.view(),
    advance: (ms: number) => {
      wall += ms;
      mono += ms;
    },
    stepWall: (ms: number) => (wall += ms),
    wall: () => wall,
    mono: () => mono,
  };
}

it("REQ_HMI_008 the video connection shows disconnected and reconnects 1s, 2s, 4s, then every 5s", () => {
  const h = harness();
  h.c.start();
  expect(h.view().video.status).toBe("CONNECTING");
  h.gw().open(); // IF-03은 따로 열려 있다
  const delays: number[] = [];
  for (let i = 0; i < 5; i++) {
    h.video().drop(1006); // DET가 닫음 (close code 무관)
    expect(h.view().video).toMatchObject({ status: "DISCONNECTED", text: "영상 연결 끊김" });
    const t = h.pending(VIDEO_URL);
    delays.push(t.ms);
    h.fire(t);
  }
  expect(delays).toEqual([1000, 2000, 4000, 5000, 5000]);
  expect(h.sockets[VIDEO_URL]!.length).toBe(6);
  expect(h.view().video.status).toBe("DISCONNECTED"); // 다시 열릴 때까지 끊김으로 표시
  h.video().open();
  expect(h.view().video.status).toBe("OK");
  expect(h.view().banner.text).not.toContain("끊김"); // IF-03 배너와 무관
  expect(h.sockets[GW_URL]!.length).toBe(1);
});

it("REQ_HMI_008 a video connection that does not open in 5s or receives nothing for 4s is closed and retried", () => {
  const h = harness();
  h.c.start();
  const connect = h.pending(VIDEO_URL);
  expect(connect.ms).toBe(5000);
  h.fire(connect); // 5초 안에 열리지 않음
  expect(h.sockets[VIDEO_URL]![0]!.closed).toBe(true);
  expect(h.view().video.status).toBe("DISCONNECTED");
  h.fire(h.pending(VIDEO_URL));
  h.video().open();
  h.video().deliver(frameBytes(1, 1)); // 받을 때마다 다시 잰다
  const idle = h.pending(VIDEO_URL);
  expect(idle.ms).toBe(4000);
  h.fire(idle); // 4초 동안 아무것도 받지 못함
  expect(h.video().closed).toBe(true);
  expect(h.gw().closed).toBe(false);
  expect(h.view().video.status).toBe("DISCONNECTED");
});

it("REQ_AI_002 a frame from the video socket is shown with its IF-03 result once decoded", async () => {
  const h = harness();
  h.c.start();
  h.gw().open();
  h.video().open();
  h.gw().deliver(detectionText(7, 5000));
  h.video().deliver(frameBytes(7, 5000, [0xff, 0xd8, 1, 2, 0xff, 0xd9]));
  expect(h.decodes.map((d) => d.bytes)).toEqual([[0xff, 0xd8, 1, 2, 0xff, 0xd9]]); // 헤더 뒤 JPEG만 디코드
  expect(h.view().video.frame).toBeNull(); // 디코드가 끝나기 전에는 받지 않은 프레임
  h.advance(30);
  h.decodes[0]!.ok({ id: "f7" });
  await flush();
  expect(h.view().video.frame).toMatchObject({ image: { id: "f7" }, frameId: 7, withResult: true });
  expect(h.view().video.frame!.boxes[0]).toEqual({ cls: "PERSON", conf: 0.8, x: 10 / 640, y: 20 / 480, w: 30 / 640, h: 40 / 480 });
  expect(h.view().latency).toEqual({ p50: h.wall() - 5000, p95: h.wall() - 5000, samples: 1, noResult: 0 });
});

it("REQ_AI_002 without a result the frame is shown without boxes by the 50ms video tick 0.5 to 0.55s after it is received", async () => {
  const h = harness();
  h.c.start();
  h.video().open();
  h.video().deliver(frameBytes(1, 1));
  h.decodes[0]!.ok({ id: "f1" });
  await flush();
  const receivedAt = h.wall();
  let shownAt: number | null = null;
  while (shownAt === null && h.wall() - receivedAt < 2000) {
    h.advance(50); // App.vue의 videoTick 주기
    h.c.videoTick();
    if (h.view().video.frame) shownAt = h.wall();
  }
  expect(shownAt! - receivedAt).toBeGreaterThanOrEqual(500);
  expect(shownAt! - receivedAt).toBeLessThanOrEqual(550);
  expect(h.view().video.frame).toMatchObject({ withResult: false, boxes: [] });
  expect(h.view().latency).toEqual({ p50: null, p95: null, samples: 0, noResult: 1 });
});

it("REQ_HMI_008 decode failures and malformed video messages are counted apart from IF-03 discards", async () => {
  const h = harness();
  h.c.start();
  h.gw().open();
  h.video().open();
  h.video().deliver("text"); // 규칙 1
  h.video().deliver(frameBytes(1, 1, [0, 0, 0, 0])); // 규칙 3
  h.video().deliver(frameBytes(2, 2));
  h.decodes[0]!.fail(); // 규칙 4
  await flush();
  h.gw().deliver("not IF-03");
  expect(h.view().video.discarded).toBe(3);
  expect(h.view().discarded).toBe(1);
  h.advance(1001); // 유효한 프레임 없이 연결 뒤 1.0초 넘음 (단조 시계)
  h.c.tick();
  expect(h.view().video.status).toBe("NO_VIDEO");
});

it("REQ_HMI_008 images are released once dropped, replaced or decoded after the connection closed", async () => {
  const h = harness();
  h.c.start();
  h.video().open();
  h.gw().open();
  for (const id of [1, 2]) h.video().deliver(frameBytes(id, id));
  h.decodes[0]!.ok({ id: "f1" });
  h.decodes[1]!.ok({ id: "f2" });
  await flush();
  h.gw().deliver(detectionText(2, 2)); // 2 표시 → 앞의 1은 버림
  expect(h.released).toEqual(["f1"]);
  h.gw().deliver(detectionText(4, 4));
  h.video().deliver(frameBytes(4, 4));
  h.decodes[2]!.ok({ id: "f4" });
  await flush();
  expect(h.view().video.frame?.image).toEqual({ id: "f4" });
  expect(h.released).toEqual(["f1", "f2"]); // 화면의 프레임이 다음 프레임으로 바뀜
  h.video().deliver(frameBytes(5, 5));
  h.video().drop(1006); // 디코드 중에 닫힘
  h.decodes[3]!.ok({ id: "f5" });
  await flush();
  expect(h.released).toEqual(["f1", "f2", "f5"]); // 늦게 끝난 디코드 결과도 해제, 화면의 f4는 흐리게 남는다
  expect(h.view().video).toMatchObject({ status: "DISCONNECTED", stale: true, frame: { image: { id: "f4" } } });
  h.fire(h.pending(VIDEO_URL));
  h.video().open();
  h.video().deliver(frameBytes(6, 6));
  h.c.stop(); // 화면의 마지막 프레임도 해제, 진행 중이던 디코드는 끝나는 대로 해제
  expect(h.released).toEqual(["f1", "f2", "f5", "f4"]);
  h.decodes[4]!.ok({ id: "f6" });
  await flush();
  expect(h.released).toEqual(["f1", "f2", "f5", "f4", "f6"]);
  expect(h.c.view().video.frame).toBeNull();
});

/**
 * 10fps 프레임과 50ms videoTick, 디코드마다 decodeMs 뒤 끝나는 5초를 가짜 시계로 돌린다(사건 순서대로).
 * 결과(IF-03)는 보내지 않는다: 모든 프레임은 기한 뒤 박스 없이 표시된다
 */
async function slowDecodeRun(decodeMs: number) {
  const h = harness();
  h.c.start();
  h.video().open();
  const start = h.mono();
  let maxInFlight = 0;
  const shown = new Set<number>();
  const statuses = new Set<string>();
  let nextFrame = start;
  let nextTick = start;
  let id = 0;
  while (h.mono() - start < 5000) {
    const due = h.decodes.filter((d) => !d.settled).map((d) => d.startedAt + decodeMs);
    const t = Math.min(nextFrame, nextTick, ...due);
    h.advance(t - h.mono());
    for (const d of h.decodes) if (!d.settled && d.startedAt + decodeMs <= h.mono()) d.ok({ id: `f${h.decodes.indexOf(d)}` });
    await flush();
    if (nextFrame <= h.mono()) {
      h.video().deliver(frameBytes(++id, 1_000 + id));
      nextFrame += 100;
    }
    if (nextTick <= h.mono()) {
      h.c.videoTick();
      h.c.tick();
      nextTick += 50;
      const v = h.view().video;
      if (v.frame) shown.add(v.frame.frameId);
      if (h.mono() - start >= 2000) statuses.add(v.status); // 처음 디코드가 끝나기 전 구간은 빼고
    }
    maxInFlight = Math.max(maxInFlight, h.decodes.filter((d) => !d.settled).length);
  }
  return { shown: [...shown], statuses: [...statuses], maxInFlight };
}

it("REQ_AI_002 frames keep showing when a decode takes longer than the frame interval", async () => {
  // PR #75 1차 리뷰 재현: 디코드 한 번이 프레임 간격의 2배(200ms)를 넘으면 한 장도 표시되지 않았다 (ICD v0.21 8.3)
  for (const decodeMs of [50, 150, 201, 250, 1000]) {
    const r = await slowDecodeRun(decodeMs);
    expect(r.maxInFlight, `D=${decodeMs}`).toBeLessThanOrEqual(2); // 실제 진행 중인 디코드도 2개까지
    expect(r.statuses, `D=${decodeMs}`).toEqual(["OK"]);
    // 표시는 디코드 끝 + 보류 0.5s. 디코드 2개를 겹쳐 돌리므로 표시 간격은 max(프레임 간격 100ms, D / 2)
    const expected = Math.floor((5000 - 500 - decodeMs) / Math.max(100, decodeMs / 2));
    expect(r.shown.length, `D=${decodeMs}`).toBeGreaterThanOrEqual(expected - 2);
    const sorted = [...r.shown].sort((a, b) => a - b);
    expect(r.shown, `D=${decodeMs} 화면은 순서를 거꾸로 가지 않는다`).toEqual(sorted);
  }
});

it("REQ_AI_002 the hold deadline in the controller follows the monotonic clock when the wall clock steps back", async () => {
  const h = harness();
  h.c.start();
  h.video().open();
  h.video().deliver(frameBytes(1, 1));
  h.decodes[0]!.ok({ id: "f1" });
  await flush();
  h.stepWall(-3_600_000); // HMI PC 시계가 1시간 뒤로 보정됨
  for (let i = 0; i < 10; i++) {
    h.advance(50);
    h.c.videoTick();
  }
  expect(h.view().video.frame?.frameId).toBe(1); // 경과 0.5s(단조 시계)에 표시
});

it("REQ_HMI_008 a decoder that throws synchronously counts as a decode failure and frees its slot", async () => {
  const h = harness([0, 1]); // 처음 두 디코드가 동기로 throw
  h.c.start();
  h.video().open();
  for (const id of [1, 2, 3]) h.video().deliver(frameBytes(id, id));
  await flush();
  expect(h.view().video.discarded).toBe(2); // 규칙 4로 셈
  expect(h.decodes.length).toBe(1); // 자리가 남아 3은 디코드를 시작함
  h.decodes[0]!.ok({ id: "f3" });
  await flush();
  h.advance(500);
  h.c.videoTick();
  expect(h.view().video.frame?.frameId).toBe(3);
});

it("REQ_HMI_004 detector link alerts and a new target advisory come through the controller and the target clears by tick", () => {
  const h = harness();
  h.c.start();
  h.gw().open();
  const kinds = () => h.view().alerts.map((a) => [a.kind, a.level, a.state]);
  expect(kinds()).toEqual([]); // 탐지 노드 link_status를 받기 전에는 경고 없음
  h.gw().deliver(detectorLink("LOST"));
  expect(kinds()).toEqual([["DETECTOR_LOST", "CAUTION", "ACTIVE"]]);
  h.gw().deliver(detectorLink("CONNECTED"));
  h.gw().deliver(detectionText(1, 1, "VEHICLE")); // 영상 연결 없이도 판정에 쓴다
  expect(kinds()).toEqual([["DETECTOR_LOST", "CAUTION", "CLEARED"], ["NEW_TARGET", "ADVISORY", "ACTIVE"]]);
  const receivedAt = h.wall();
  let goneAt: number | null = null;
  while (goneAt === null && h.wall() - receivedAt < 3000) {
    h.advance(250);
    h.c.tick();
    if (!kinds().some(([k]) => k === "NEW_TARGET")) goneAt = h.wall();
  }
  expect(goneAt! - receivedAt).toBeGreaterThan(1000); // SRS 표 3-1: 1.0초 넘게 받지 않으면 풀림
  expect(goneAt! - receivedAt).toBeLessThanOrEqual(1250); // 판정 주기 0.25초
});
