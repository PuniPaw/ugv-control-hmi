// 지연 실측 (STP 4장 "지연 실측"): 탐지 지연(REQ-PERF-002, TBD-01 기준선)과 텔레메트리 화면 반영 지연(REQ-PERF-001)
// 실제 GW + SIM + DET(결정적 스텁) + HMI(vite dev)를 띄우고, HMI 상태 패널이 보이는 최근 10초 p50·p95를 10초마다 읽는다.
// 창은 대략 겹치지 않는다: 패널 창은 읽은 시각이 아니라 마지막 화면 갱신 시각 기준 10초라 경계가 프레임 간격(100ms)
// 안에서 밀리고, 그래서 창별 표본 합이 표시 프레임 수보다 몇 개 많을 수 있다. 측정 동안 표시한 프레임의 frame_id 빈 곳
// (건너뛴 프레임: DET가 건너뛴 것과 HMI가 디코드 상한으로 버린 것을 함께 셈)과 IF-04 onmessage 처리 시간도 센다.
//
//   node e2e/latency.mjs [--duration <s>] [--remote] [--frames <dir>]
//
// --duration: 잴 시간(초, 10의 배수로 올림, 기본 60). 측정 전에 10초 동안 창을 채운다.
// --remote:   DET를 별도 네트워크 네임스페이스(veth, MTU 1500)에 띄워 HMI와 다른 호스트를 모사한다. loopback과 달리
//             프레임이 여러 TCP 세그먼트로 나뉘고 HMI 커널의 지연 ACK가 DET의 송신 판정(SDD 10.5)에 들어간다.
//             인위 RTT는 넣지 않는다(netem 없음). root와 iproute2(`ip`)가 필요하다.
// --frames:   DET가 재생할 JPEG 디렉터리(기본: 스텁 영상, 장당 약 5KiB). 카메라 크기 프레임은
//             `python3 tools/gen_det_frames.py --noise <dir>`(장당 약 72KiB)로 만든다.
//
// 전제: gateway/build/ugvc_gateway 빌드, python3(websockets), playwright(전역이면 NODE_PATH=$(npm root -g)).
// 탐지 지연 값은 스텁 탐지기 기준이라 추론 시간이 빠진 전달·표시 지연이다(ADR-004).
// 텔레메트리 지연은 측정 동안 SIM이 보낸 TELEMETRY마다 헤더 timestamp(송신 시각) → 그 seq 이상이 상태 패널에 반영된 화면
// 프레임(rAF) 시각이다(telemetryLatency.mjs). SIM은 항상 기본 네임스페이스(GW와 한 PC)에서 돈다. p95가 100ms를
// 넘으면 실패한다(REQ-PERF-001). 탐지 지연은 목표값이 TBD-01이라 판정하지 않는다.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { recordShownTelemetry, timeVideoOnmessage } from "./probes.mjs";
import { TELEMETRY_MIN_SAMPLES_PER_S, TELEMETRY_P95_LIMIT_MS, telemetryLatency } from "./telemetryLatency.mjs";
import { freePort, startDet, startGateway, startSim, startVite, stopAll } from "./procs.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");

const WINDOW_S = 10; // 상태 패널의 지연 창 (SRS REQ-PERF-002)
function usage(msg) {
  console.error(`${msg}\n사용: node e2e/latency.mjs [--duration <초, 양의 정수>] [--remote] [--frames <디렉터리>]`);
  process.exit(2);
}
/** `--name 값`의 값. 플래그가 없으면 null, 값이 없거나 다른 플래그면 종료 */
function optValue(name) {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) usage(`${name} 뒤에 값이 없음`);
  return v;
}
const durationS = Number(optValue("--duration") ?? 60);
if (!Number.isInteger(durationS) || durationS <= 0) usage(`--duration은 양의 정수(초)여야 함`);
const windows = Math.ceil(durationS / WINDOW_S);
const remote = process.argv.includes("--remote");
const frames = optValue("--frames");

/** DET 쪽 네임스페이스와 veth 한 쌍. HMI(브라우저)·GW는 기본 네임스페이스의 10.231.0.1, DET는 10.231.0.2 */
const NETNS = `ugvc-det-${process.pid}`;
const VETH = `ugvc${process.pid % 100000}`;
const ip = (...args) => execFileSync("ip", args, { stdio: ["ignore", "ignore", "pipe"] });
function netnsUp() {
  ip("netns", "add", NETNS);
  ip("link", "add", VETH, "type", "veth", "peer", "name", `${VETH}d`);
  ip("link", "set", `${VETH}d`, "netns", NETNS);
  ip("addr", "add", "10.231.0.1/24", "dev", VETH);
  ip("link", "set", VETH, "up");
  ip("netns", "exec", NETNS, "ip", "addr", "add", "10.231.0.2/24", "dev", `${VETH}d`);
  ip("netns", "exec", NETNS, "ip", "link", "set", `${VETH}d`, "up");
  ip("netns", "exec", NETNS, "ip", "link", "set", "lo", "up");
}
function netnsDown() {
  try { ip("link", "del", VETH); } catch { /* 이미 없음 */ }
  try { ip("netns", "del", NETNS); } catch { /* 이미 없음 */ }
}

/** 측정이 정말 veth를 지났는지(HMI 쪽 수신 바이트)와 HMI 쪽 커널이 보낸 지연 ACK 수(TcpExtDelayedACKs).
 * 지연 ACK는 네임스페이스 전체 계수라 GW·vite의 loopback 연결도 들어간다(영상 연결의 상한) */
function netCounters() {
  const lines = readFileSync("/proc/net/netstat", "utf8").split("\n").filter((l) => l.startsWith("TcpExt:"));
  const [names, values] = lines.map((l) => l.trim().split(/\s+/));
  return {
    vethRxBytes: Number(readFileSync(`/sys/class/net/${VETH}/statistics/rx_bytes`, "utf8")),
    delayedAcks: Number(values[names.indexOf("DelayedACKs")]),
  };
}

/** 상태 패널의 "N ms"를 수로 (표본이 없으면 null) */
const ms = (t) => (t.trim() === "—" ? null : Number(t.trim().replace(/ ms$/, "")));

async function measure(browser) {
  const ports = { vehicle: await freePort(), detector: await freePort(), sim: await freePort() };
  const gw = await startGateway(ports, 0);
  const videoPort = await freePort();
  const videoHost = remote ? "10.231.0.2" : "127.0.0.1";
  await startDet(ports, videoPort, { frames, ...(remote && { netns: NETNS, gwHost: "10.231.0.1", videoHost }) });
  const sim = startSim(ports); // STANDBY로 기동해 제자리에 있어도 10Hz로 보낸다
  const vitePort = await freePort();
  await startVite(vitePort, `ws://127.0.0.1:${gw.wsPort}/ws`, `ws://${videoHost}:${videoPort}/video`);

  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(timeVideoOnmessage);
  await page.addInitScript(recordShownTelemetry);
  await page.addInitScript(() => {
    // 표시한 프레임(frame_id 변화)
    window.__shown = [];
    new MutationObserver(() => {
      const v = document.querySelector('[data-testid="video-panel"]');
      const id = v?.dataset.frameId;
      if (id && window.__shown.at(-1)?.id !== Number(id)) window.__shown.push({ id: Number(id), withResult: v.dataset.withResult === "true" });
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-frame-id"] });
  });
  await page.goto(`http://127.0.0.1:${vitePort}/`);
  await page.locator('[data-testid="video-panel"][data-status="OK"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="link-state-VEHICLE"]', { hasText: "CONNECTED" }).waitFor({ timeout: 10000 });
  console.log(`· 배치: ${remote ? "DET를 별도 네트워크 네임스페이스(veth)에" : "한 PC(loopback)"}, 영상 ${frames ?? "스텁 기본"}, 창 채우기 ${WINDOW_S}초 뒤 ${windows}개 창 측정`);
  await page.waitForTimeout(WINDOW_S * 1000);
  await page.evaluate(() => {
    window.__shown = [];
    window.__videoMsgMs = [];
  });
  const telemetryFrom = sim.sent.length;
  const netBefore = remote ? netCounters() : null;

  const rows = [];
  for (let i = 0; i < windows; i++) {
    await page.waitForTimeout(WINDOW_S * 1000);
    const [p50, p95, samples, noResult] = await Promise.all(
      ["latency-p50", "latency-p95", "latency-samples", "latency-no-result"].map((t) => page.getByTestId(t).innerText()),
    );
    const row = { p50: ms(p50), p95: ms(p95), samples: Number(samples), noResult: Number(noResult) };
    rows.push(row);
    console.log(`  창 ${i + 1}: p50 ${row.p50}ms · p95 ${row.p95}ms · 표본 ${row.samples} · 결과 없이 표시 ${row.noResult}`);
  }
  const netAfter = remote ? netCounters() : null;
  const { shown, msgMs, telemetryShown } = await page.evaluate(() => ({
    shown: window.__shown, msgMs: window.__videoMsgMs, telemetryShown: window.__readTelemetryShown(),
  }));
  const telemetry = telemetryLatency(sim.sent.slice(telemetryFrom), telemetryShown.shown, telemetryShown.readAt);
  // 판정은 요약보다 먼저: 표본 없는 창(null)이나 계측하지 못한 onmessage가 요약값(최대)에 섞여 그럴듯한 수로 나오지 않게
  if (errors.length) throw new Error(`페이지 오류: ${errors.join(" | ")}`);
  if (rows.some((r) => r.p50 === null || r.p95 === null)) throw new Error(`표본이 없는 창이 있음 (영상 또는 탐지 결과가 끊김): ${JSON.stringify(rows)}`);
  if (msgMs.length === 0) throw new Error("IF-04 onmessage를 한 번도 재지 못함 (앱이 onmessage setter를 쓰지 않거나 영상이 없음)");
  // 상태 패널이 seq를 내보내지 않거나 SIM 송신 기록이 끊기면 여기서 걸린다 (화면 반영이 멈춘 것은 late로 p95에 들어간다)
  if (telemetry.samples < windows * WINDOW_S * TELEMETRY_MIN_SAMPLES_PER_S) throw new Error(`텔레메트리 표본 부족: ${JSON.stringify(telemetry)}`);
  const skipped = shown.slice(1).reduce((n, f, i) => n + Math.max(0, f.id - shown[i].id - 1), 0);
  const span = shown.length ? shown.at(-1).id - shown[0].id + 1 : 0;
  const summary = {
    layout: remote ? "remote-veth" : "loopback",
    frames: frames ?? "stub",
    windows: rows.length,
    p50Max: Math.max(...rows.map((r) => r.p50)),
    p95Max: Math.max(...rows.map((r) => r.p95)),
    samples: rows.reduce((n, r) => n + r.samples, 0),
    noResult: rows.reduce((n, r) => n + r.noResult, 0),
    shownFrames: shown.length,
    skippedFrames: skipped,
    skippedPct: span ? Math.round((1000 * skipped) / span) / 10 : null,
    onmessageMaxMs: Math.round(Math.max(...msgMs) * 10) / 10,
    telemetry,
    ...(remote && {
      vethRxMB: Math.round((netAfter.vethRxBytes - netBefore.vethRxBytes) / 1e5) / 10,
      delayedAcks: netAfter.delayedAcks - netBefore.delayedAcks,
    }),
  };
  console.log(`· 요약: 창별 p50 최대 ${summary.p50Max}ms, p95 최대 ${summary.p95Max}ms, 표본 ${summary.samples}, 결과 없이 표시 ${summary.noResult}`);
  console.log(`        표시 ${summary.shownFrames}프레임, 건너뜀 ${summary.skippedFrames}프레임(${summary.skippedPct}%), IF-04 onmessage 최대 ${summary.onmessageMaxMs}ms`);
  console.log(`        텔레메트리 → 화면 p50 ${telemetry.p50}ms, p95 ${telemetry.p95}ms, 최대 ${telemetry.max}ms (표본 ${telemetry.samples}, 다음 것에 덮여 함께 반영 ${telemetry.covered}, 반영 안 됨 ${telemetry.late})`);
  if (remote) console.log(`        veth 수신 ${summary.vethRxMB}MB, HMI 쪽 네임스페이스 지연 ACK ${summary.delayedAcks}회(loopback 연결 포함)`);
  console.log(JSON.stringify(summary));
  if (telemetry.p95 > TELEMETRY_P95_LIMIT_MS) throw new Error(`텔레메트리 지연 p95 ${telemetry.p95}ms > ${TELEMETRY_P95_LIMIT_MS}ms (REQ-PERF-001)`);
}

let browser = null;
let cleaning = null;
/** 띄운 브라우저·프로세스·네임스페이스를 한 번만 정리한다 (정상 종료와 신호 종료가 함께 부름) */
function cleanup() {
  cleaning ??= (async () => {
    await browser?.close().catch(() => {});
    await stopAll();
    if (remote) netnsDown();
  })();
  return cleaning;
}
// 측정 중 Ctrl-C·SIGTERM: finally가 돌지 않으므로 여기서 정리하고 끝낸다 (--remote의 netns·veth, detached 자식)
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.once(sig, () => {
    console.error(`${sig}: 정리하고 끝냄`);
    cleanup().finally(() => process.exit(130));
  });
}

try {
  if (remote) netnsUp();
  // Playwright의 신호 처리기는 브라우저만 닫고 바로 끝내므로 끄고, 위 처리기가 모두 정리한다
  browser = await chromium.launch({ handleSIGINT: false, handleSIGTERM: false });
  await measure(browser);
} catch (e) {
  console.error("FAIL:", e.message);
  process.exitCode = 1;
} finally {
  await cleanup();
}
