// 시연 점검(smoke.mjs)과 지연 측정(latency.mjs)이 함께 쓰는 프로세스 기동·정지.
// 띄운 프로세스는 모두 기억해 두었다가 stopAll()로 끝낸다.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HMI = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = resolve(HMI, "..");
const GW_BIN = process.env.UGVC_GATEWAY_BIN ?? resolve(REPO, "gateway/build/ugvc_gateway");
const START_TIMEOUT_MS = 15000;
const PYTHON_ENV = { ...process.env, PYTHONPATH: `${resolve(REPO, "python")}:.` };

const children = [];

export function freePort() {
  return new Promise((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

function run(cmd, args, opts = {}) {
  // detached: 프로세스 그룹째 끝낼 수 있게 (npx → vite처럼 자식을 띄우는 명령)
  const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], detached: true, ...opts });
  children.push(p);
  return p;
}

/** 출력에서 pattern이 나올 때까지 기다린다. 먼저 끝나거나 시간이 지나면 실패 */
function waitOutput(p, stream, pattern, what) {
  return new Promise((ok, fail) => {
    let buf = "";
    const timer = setTimeout(() => fail(new Error(`${what}: ${START_TIMEOUT_MS}ms 안에 시작하지 않음\n${buf}`)), START_TIMEOUT_MS);
    p[stream].on("data", (d) => {
      buf += d;
      const m = buf.match(pattern);
      if (m) {
        clearTimeout(timer);
        ok(m);
      }
    });
    p.on("exit", (c) => {
      clearTimeout(timer);
      fail(new Error(`${what} 종료 (${c})\n${buf}`));
    });
  });
}

export async function startGateway(ports, wsPort) {
  const gw = run(GW_BIN, [
    "--vehicle-port", String(ports.vehicle), "--detector-port", String(ports.detector),
    "--sim-port", String(ports.sim), "--ws-port", String(wsPort),
  ]);
  gw.stdout.resume(); // IF-03 stdout은 버린다 (파이프가 차서 GW가 막히지 않도록)
  // 진단(stderr)은 모아 둔다: 명령이 실제로 SIM에 나갔는지(`cmd sent`)를 화면이 아니라 GW 기록으로 확인
  let log = "";
  gw.stderr.on("data", (d) => (log += d));
  const m = await waitOutput(gw, "stderr", /ws:\/\/[^:]+:(\d+)\/ws/, "GW");
  /** 이 GW가 SIM에 보낸 명령의 req_id, 처음 보낸 순서대로 (`cmd sent`는 재전송마다 찍히므로 같은 req_id는 하나로) */
  const sentReqIds = () => [...new Set([...log.matchAll(/cmd sent req="([^"]*)"/g)].map((x) => x[1]))];
  return { proc: gw, wsPort: Number(m[1]), sentReqIds };
}

/**
 * SIM은 GW의 HEARTBEAT·COMMAND를 sim 포트로 받고 TELEMETRY·ACK를 vehicle 포트로 보낸다 (HEARTBEAT가 없으면 3초 뒤 Failsafe 정지).
 * sim.sent: 보낸 TELEMETRY의 {seq, ts}, 보낸 순서 (`-v` 출력의 프레임에서 헤더 timestamp를 읽음. 텔레메트리 지연 REQ-PERF-001)
 */
export function startSim(ports, extraArgs = []) {
  const sim = run("python3", ["-m", "ugvc_sim", "--port", String(ports.sim), "--gw-port", String(ports.vehicle), "-v", ...extraArgs], {
    cwd: resolve(REPO, "sim"),
    env: PYTHON_ENV,
  });
  // stdout은 계속 읽는다 (파이프가 차서 SIM이 막히면 HEARTBEAT를 못 읽어 Failsafe로 오판). 사건 기록 줄은 버린다
  sim.sent = [];
  createInterface({ input: sim.stdout }).on("line", (line) => {
    const m = line.match(/^seq=(\d+) ([0-9a-f]{40,})$/);
    if (m) sim.sent.push({ seq: Number(m[1]), ts: Number(BigInt(`0x${m[2].slice(16, 32)}`)) }); // 헤더 8~15바이트 = timestamp u64
  });
  sim.stderr.resume();
  return sim;
}

/**
 * DET는 DETECTION(IF-02)을 GW 탐지 포트로, 영상(IF-04)을 HMI가 접속할 포트에서 연다. 스텁 영상 50장을 10Hz로 순환.
 * netns를 주면 그 네트워크 네임스페이스 안에서 띄운다(HMI와 다른 호스트를 모사, latency.mjs --remote). frames는 재생할 JPEG 디렉터리.
 */
export async function startDet(ports, videoPort, { netns = null, gwHost = "127.0.0.1", videoHost = "127.0.0.1", frames = null } = {}) {
  const args = ["-m", "ugvc_det", "--gw-host", gwHost, "--gw-port", String(ports.detector), "--video-host", videoHost, "--video-port", String(videoPort)];
  if (frames) args.push("--frames", resolve(frames));
  const [cmd, argv] = netns ? ["ip", ["netns", "exec", netns, "python3", ...args]] : ["python3", args];
  const det = run(cmd, argv, { cwd: resolve(REPO, "detector"), env: PYTHON_ENV });
  det.stdout.resume(); // 송신 오류 기록(GW가 멈춘 동안 send_error)은 버린다
  await waitOutput(det, "stderr", /IF-04 ws:\/\/[^:]+:\d+\/video/, "DET");
  return det;
}

export async function startVite(port, gwUrl, videoUrl) {
  const vite = run("npx", ["vite", "--port", String(port), "--strictPort"], {
    cwd: HMI,
    env: { ...process.env, VITE_GW_URL: gwUrl, VITE_VIDEO_URL: videoUrl },
  });
  await waitOutput(vite, "stdout", /Local:/, "vite");
  return vite;
}

export async function stop(p) {
  if (p.exitCode !== null || p.signalCode !== null) return;
  const exited = new Promise((ok) => p.once("exit", ok));
  process.kill(-p.pid, "SIGTERM");
  await exited;
}

export async function stopAll() {
  for (const c of children) await stop(c).catch(() => {});
}
