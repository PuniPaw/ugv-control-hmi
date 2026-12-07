// README 화면 캡처 (docs/images/hmi.png). 실제 GW + SIM + DET(결정적 스텁) + HMI(vite dev)를 띄우고
// 경로점 3개로 주행시킨 뒤, 궤적이 쌓이고 영상에 탐지 박스 3개(VEHICLE·ARMORED_VEHICLE·UNKNOWN)가 보일 때 찍는다.
// 판정은 하지 않는다(시연 점검은 smoke.mjs). 화면 구성이 바뀌면 다시 찍어 커밋한다.
//
//   node e2e/screenshot.mjs [--out <png>] [--drive <s>]
//
// --out:   저장할 파일(기본: 저장소 docs/images/hmi.png)
// --drive: 찍기 전에 주행시킬 시간(초, 기본 40). 궤적 길이가 이것으로 정해진다
// 전제는 smoke.mjs와 같다: gateway/build/ugvc_gateway 빌드, python3(websockets), playwright(전역이면 NODE_PATH=$(npm root -g)).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { freePort, REPO, startDet, startGateway, startSim, startVite, stopAll } from "./procs.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");

function usage(msg) {
  console.error(`${msg}\n사용: node e2e/screenshot.mjs [--out <png>] [--drive <초, 양의 정수>]`);
  process.exit(2);
}
/** `--name 값`의 값. 플래그가 없으면 dflt, 값이 없거나 다른 플래그면 종료 */
function arg(name, dflt) {
  const i = process.argv.indexOf(name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) usage(`${name} 뒤에 값이 없음`);
  return v;
}
const out = resolve(arg("--out", resolve(REPO, "docs/images/hmi.png")));
const driveS = Number(arg("--drive", "40"));
if (!Number.isInteger(driveS) || driveS <= 0) usage("--drive는 양의 정수(초)여야 함");

// SIM 시작 위치(36.1234567, 127.7654321)에서 북동쪽으로 돌아가는 경로. 4.5m/s라 40초면 첫 점을 지나 둘째 점으로 향한다
const WAYPOINTS = [
  ["36.1236500", "127.7668000"],
  ["36.1246000", "127.7676000"],
  ["36.1252000", "127.7662000"],
];

let browser = null;
try {
  const ports = { vehicle: await freePort(), detector: await freePort(), sim: await freePort() };
  const gw = await startGateway(ports, 0);
  const videoPort = await freePort();
  await startDet(ports, videoPort);
  startSim(ports);
  const vitePort = await freePort();
  await startVite(vitePort, `ws://127.0.0.1:${gw.wsPort}/ws`, `ws://127.0.0.1:${videoPort}/video`);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${vitePort}/`);
  await page.locator('[data-testid="cmd-panel"][data-blocked="false"]').waitFor({ timeout: 10000 });
  // 경로점마다 SIM이 수락할 때까지 기다린다: 하나라도 빠진 화면으로 커밋된 캡처를 덮어쓰지 않게
  for (const [i, [lat, lon]] of WAYPOINTS.entries()) {
    await page.getByTestId("wp-lat").fill(lat);
    await page.getByTestId("wp-lon").fill(lon);
    await page.getByTestId("cmd-WAYPOINT").click();
    await page.getByTestId("cmd-send").click();
    await page.waitForFunction(
      (n) => [...document.querySelectorAll('[data-testid="cmd-row-text"]')].filter((e) => e.textContent.startsWith("수락")).length === n,
      i + 1,
      { timeout: 5000 },
    );
  }
  console.log(`· 경로점 ${WAYPOINTS.length}개 송신, ${driveS}초 주행`);
  await page.waitForTimeout(driveS * 1000);
  // 스텁 패턴 k = frame_id % 50이 30~44이면 박스 3개 (detector/ugvc_det/stub.py). 5초 주기라 길어도 5초 기다린다
  await page.locator('[data-testid="video-panel"][data-box-count="3"][data-with-result="true"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300); // 박스 3개가 처음 나온 프레임보다 조금 뒤 (NEW_TARGET 경고가 목록에 그려진 뒤)
  await page.screenshot({ path: out });
  console.log(`· 저장: ${out}`);
} catch (e) {
  console.error("FAIL:", e.message);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await stopAll();
}
