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

function harness() {
  let wall = 1_000_000;
  const sockets: Record<string, FakeSocket[]> = { [GW_URL]: [], [VIDEO_URL]: [] };
  const timers: Array<{ fn: () => void; ms: number; done: boolean }> = [];
  const decodes: Array<{ bytes: number[]; ok: (img: Img) => void; fail: () => void }> = [];
  const released: string[] = [];
  let last: View<Img> | null = null;
  const c = new HmiController<Img>(
    GW_URL,
    {
      now: () => wall,
      monotonic: () => wall,
      newReqId: () => "r",
      openSocket: (url) => {
        const s = new FakeSocket();
        sockets[url]!.push(s);
        return s;
      },
      setTimer: (fn, ms) => {
        const t = { fn, ms, done: false };
        timers.push(t);
        return t;
      },
      clearTimer: (h) => ((h as { done: boolean }).done = true),
      video: {
        url: VIDEO_URL,
        decode: (jpeg) => new Promise<Img>((ok, fail) => decodes.push({ bytes: [...jpeg], ok, fail: () => fail(new Error("decode")) })),
        release: (img) => released.push(img.id),
      },
    },
    (v) => (last = v),
  );
  const video = () => sockets[VIDEO_URL]!.at(-1)!;
  const gw = () => sockets[GW_URL]!.at(-1)!;
  return {
    c, sockets, timers, decodes, released, video, gw,
    view: () => last ?? c.view(),
    advance: (ms: number) => (wall += ms),
    wall: () => wall,
    /** 영상 소켓에 걸린 타이머 중 아직 살아 있는 마지막 것 (재접속 대기 등) */
    pendingTimer: () => timers.filter((t) => !t.done).at(-1)!,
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
    const t = h.pendingTimer();
    delays.push(t.ms);
    t.fn();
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
  h.gw().open(); // IF-03 접속 제한 타이머는 무수신 제한으로 바뀐다: 남은 5초 타이머는 영상 것
  const connect = h.timers.filter((t) => t.ms === 5000 && !t.done);
  expect(connect.length).toBe(1);
  connect[0]!.fn(); // 5초 안에 열리지 않음
  expect(h.sockets[VIDEO_URL]![0]!.closed).toBe(true);
  expect(h.view().video.status).toBe("DISCONNECTED");
  h.pendingTimer().fn();
  h.video().open();
  h.video().deliver(frameBytes(1, 1)); // 받을 때마다 다시 잰다: 가장 최근에 건 4초 타이머가 영상 것
  const idle = h.timers.filter((t) => t.ms === 4000 && !t.done).at(-1)!;
  idle.fn(); // 4초 동안 아무것도 받지 못함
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
  h.advance(1001); // 유효한 프레임 없이 연결 뒤 1.0초 넘음
  h.c.tick();
  expect(h.view().video.status).toBe("NO_VIDEO");
});

it("REQ_HMI_008 images are released once dropped, replaced or decoded after the connection closed", async () => {
  const h = harness();
  h.c.start();
  h.video().open();
  for (const id of [1, 2]) h.video().deliver(frameBytes(id, id));
  h.decodes[0]!.ok({ id: "f1" });
  h.decodes[1]!.ok({ id: "f2" });
  await flush();
  h.gw().open();
  h.gw().deliver(detectionText(2, 2)); // 2 표시 → 앞의 1은 버림
  expect(h.released).toEqual(["f1"]);
  h.video().deliver(frameBytes(3, 3));
  h.video().drop(1006); // 디코드 중에 닫힘
  h.decodes[2]!.ok({ id: "f3" });
  await flush();
  expect(h.released).toEqual(["f1", "f3"]); // 늦게 끝난 디코드 결과도 해제, 화면의 f2는 남는다
  expect(h.view().video).toMatchObject({ status: "DISCONNECTED", stale: true, frame: { image: { id: "f2" } } });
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
