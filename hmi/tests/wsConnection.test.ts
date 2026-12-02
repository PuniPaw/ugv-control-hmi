// WebSocket 재접속 상태 기계 (IF-03·IF-04 공용) (가짜 소켓·가짜 타이머). describe 없음: it 제목이 STP의 시험 이름이다.
import { expect, it } from "vitest";
import {
  CONNECT_TIMEOUT_MS, WsConnection, IDLE_TIMEOUT_MS, defaultGwUrl, defaultVideoUrl, type ConnEvent,
} from "../src/net/wsConnection";
import { FakeSocket } from "./fakeSocket";

interface Timer { fn: () => void; ms: number; cleared: boolean; fired: boolean }

function harness(opts: { throwOn?: number[] } = {}) {
  const sockets: FakeSocket[] = [];
  const timers: Timer[] = [];
  const states: Array<[ConnEvent["state"], number | undefined, string | undefined]> = [];
  const events: ConnEvent[] = [];
  const texts: unknown[] = [];
  let opens = 0;
  const conn = new WsConnection(
    "ws://gw/ws",
    {
      onMessage: (d) => texts.push(d),
      onState: (ev) => {
        events.push(ev);
        states.push(ev.state === "WAITING_RETRY" ? [ev.state, ev.retryInMs, ev.reason] : [ev.state, undefined, undefined]);
      },
    },
    {
      openSocket: () => {
        opens += 1;
        if (opts.throwOn?.includes(opens)) throw new SyntaxError("bad url");
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      setTimer: (fn, ms) => {
        const t = { fn, ms, cleared: false, fired: false };
        timers.push(t);
        return t;
      },
      clearTimer: (h) => {
        (h as Timer).cleared = true;
      },
    },
  );
  const pending = () => timers.filter((t) => !t.cleared && !t.fired);
  /** 대기 중인 타이머(항상 하나)를 만료시킨다 */
  const fire = () => {
    const p = pending();
    expect(p.length).toBe(1);
    p[0]!.fired = true;
    p[0]!.fn();
  };
  const last = () => sockets[sockets.length - 1]!;
  const retryDelays = () => states.filter(([s]) => s === "WAITING_RETRY").map(([, ms]) => ms);
  return { conn, sockets, pending, fire, last, states, events, texts, retryDelays };
}

it("REQ_HMI_006 retries with 1s, 2s, 4s, 5s, 5s while the GW is unreachable", () => {
  const h = harness();
  h.conn.start();
  for (let i = 0; i < 5; i++) {
    h.last().drop();
    h.fire();
  }
  expect(h.retryDelays()).toEqual([1000, 2000, 4000, 5000, 5000]);
  expect(h.sockets.length).toBe(6);
});

it("REQ_HMI_006 connect attempts say why: first, retry with the failure count, resync", () => {
  const h = harness();
  h.conn.start();
  h.last().drop();
  h.fire();
  h.last().open();
  h.conn.resync();
  expect(h.events.filter((e) => e.state === "CONNECTING")).toEqual([
    { state: "CONNECTING", cause: "first" },
    { state: "CONNECTING", cause: "retry", failures: 1 },
    { state: "CONNECTING", cause: "resync" },
  ]);
});

it("REQ_HMI_006 resets the delay to 1s after a successful connection", () => {
  const h = harness();
  h.conn.start();
  h.last().drop();
  h.fire();
  h.last().drop();
  h.fire();
  h.last().open();
  h.last().drop(); // GW가 뒤처진 HMI를 끊음
  expect(h.retryDelays()).toEqual([1000, 2000, 1000]);
});

it("REQ_HMI_006 an open connection that receives nothing for 4s is closed and retried", () => {
  const h = harness();
  h.conn.start();
  const s = h.last();
  s.open();
  expect(h.pending().map((t) => t.ms)).toEqual([IDLE_TIMEOUT_MS]); // 열린 직후부터 잰다
  s.deliver("a"); // 받을 때마다 다시 잰다
  expect(h.pending().map((t) => t.ms)).toEqual([IDLE_TIMEOUT_MS]);
  h.fire(); // FIN/RST 없이 GW가 사라짐
  expect(s.closed).toBe(true);
  expect(h.states.at(-1)).toEqual(["WAITING_RETRY", 1000, "idle timeout"]);
  s.deliver("late"); // 버린 소켓의 이벤트는 전달되지 않는다
  expect(h.texts).toEqual(["a"]);
});

it("REQ_HMI_006 a connect attempt that does not open within 5s is closed and retried", () => {
  const h = harness();
  h.conn.start();
  expect(h.pending().map((t) => t.ms)).toEqual([CONNECT_TIMEOUT_MS]);
  h.fire();
  expect(h.sockets[0]!.closed).toBe(true);
  expect(h.states.at(-1)).toEqual(["WAITING_RETRY", 1000, "connect timeout"]);
});

it("REQ_HMI_006 a socket constructor that throws goes through the same retry path", () => {
  const h = harness({ throwOn: [2, 3] });
  h.conn.start();
  h.last().drop();
  h.fire(); // 두 번째 시도: throw
  expect(h.states.at(-1)).toEqual(["WAITING_RETRY", 2000, "bad url"]);
  h.fire(); // 세 번째 시도: throw
  h.fire(); // 네 번째 시도: 성공
  expect(h.retryDelays()).toEqual([1000, 2000, 4000]);
  expect(h.sockets.length).toBe(2);
});

it("REQ_HMI_006 resync() reconnects at once without counting a failure", () => {
  const h = harness();
  h.conn.start();
  const s = h.last();
  s.open();
  h.conn.resync();
  expect(s.closed).toBe(true);
  expect(h.sockets.length).toBe(2); // 기다리지 않고 바로 새 소켓
  expect(h.events.at(-1)).toEqual({ state: "CONNECTING", cause: "resync" });
  expect(h.states.some(([st]) => st === "WAITING_RETRY")).toBe(false); // 연결 끊김으로 알리지 않음
  s.deliver("old"); // 버린 소켓의 이벤트는 전달되지 않음
  expect(h.texts).toEqual([]);
  h.last().drop(); // 재설정 접속이 실패하면 그때부터는 보통의 재시도 (1s부터)
  expect(h.retryDelays()).toEqual([1000]);
  h.conn.stop();
  h.conn.resync(); // 정지 뒤에는 아무것도 하지 않음
  expect(h.sockets.length).toBe(2);
  expect(h.pending()).toEqual([]);
});

it("REQ_HMI_008 passes text and binary messages through unchanged for the boundary parser", () => {
  // IF-04는 텍스트 메시지를 폐기로 세야 하므로(ICD 8.2 규칙 1) 연결은 걸러 내지 않는다. 구분은 호출자의 경계에서
  const h = harness();
  h.conn.start();
  h.last().open();
  const bin = new ArrayBuffer(4);
  h.last().deliver('{"type":"stats"}');
  h.last().deliver(bin);
  expect(h.texts).toEqual(['{"type":"stats"}', bin]);
});

it("REQ_HMI_006 stop() closes the socket, stops all events and schedules no retry", () => {
  const h = harness();
  h.conn.start();
  const s = h.last();
  s.open();
  h.conn.stop();
  expect(s.closed).toBe(true);
  s.deliver("after-stop");
  s.drop();
  expect(h.texts).toEqual([]);
  expect(h.pending()).toEqual([]);
});

it("REQ_HMI_006 calling start() twice keeps a single live socket", () => {
  const h = harness();
  h.conn.start();
  h.conn.start();
  expect(h.sockets[0]!.closed).toBe(true);
  h.sockets[0]!.deliver("from-first-socket");
  h.sockets[1]!.open();
  h.sockets[1]!.deliver("from-second");
  expect(h.texts).toEqual(["from-second"]);
  expect(h.pending().length).toBe(1);
});

it("REQ_HMI_006 default URL follows the page host, override wins", () => {
  expect(defaultGwUrl("10.0.0.5")).toBe("ws://10.0.0.5:8080/ws");
  expect(defaultGwUrl("", undefined)).toBe("ws://127.0.0.1:8080/ws");
  expect(defaultGwUrl("x", "ws://gw:9000/ws")).toBe("ws://gw:9000/ws");
});

it("REQ_HMI_008 default video URL is the page host on port 8081 path /video, override wins", () => {
  // ICD 8.1: ws://<DET>:8081/video
  expect(defaultVideoUrl("10.0.0.5")).toBe("ws://10.0.0.5:8081/video");
  expect(defaultVideoUrl("")).toBe("ws://127.0.0.1:8081/video");
  expect(defaultVideoUrl("x", "ws://det:9001/video")).toBe("ws://det:9001/video");
});

it("REQ_CMD_001 send() writes only to an open socket and never queues or resends", () => {
  const h = harness();
  expect(h.conn.send("before-start")).toBe(false);
  h.conn.start();
  expect(h.conn.send("connecting")).toBe(false); // 아직 열리지 않음
  h.last().open();
  expect(h.conn.send("a")).toBe(true);
  expect(h.last().sent).toEqual(["a"]);
  h.last().send = () => {
    throw new Error("InvalidStateError");
  };
  expect(h.conn.send("closing")).toBe(false);
  h.last().drop();
  expect(h.conn.send("after-drop")).toBe(false);
  h.fire(); // 재접속
  h.last().open();
  expect(h.last().sent).toEqual([]); // 새 소켓에 이전 텍스트를 다시 보내지 않는다
  expect(h.sockets[0]!.sent).toEqual(["a"]);
  h.conn.stop();
  expect(h.conn.send("after-stop")).toBe(false);
});
