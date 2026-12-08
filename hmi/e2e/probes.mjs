// 시연 점검(smoke.mjs)과 지연 측정(latency.mjs)이 함께 쓰는 페이지 계측. page.addInitScript(fn)로 넣는다.
// Playwright가 함수 본문만 페이지로 보내므로 바깥 변수를 쓰지 않는다.

/**
 * IF-04 메시지 하나를 앱의 onmessage가 처리하는 시간(ms)을 window.__videoMsgMs에 쌓는다 (STP TC-HMI-008-16, ICD 8.1).
 * 앱은 ws.onmessage setter로 처리기를 단다(hmi/src/net/wsConnection.ts). 그때의 window.WebSocket을 이어받으므로
 * 다른 init 스크립트가 WebSocket을 감싸도 순서와 상관없이 함께 동작한다.
 */
export function timeVideoOnmessage() {
  window.__videoMsgMs = [];
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    set onmessage(fn) {
      if (!String(this.url).endsWith("/video") || typeof fn !== "function") {
        super.onmessage = fn;
        return;
      }
      super.onmessage = (e) => {
        const t0 = performance.now();
        try {
          return fn.call(this, e);
        } finally {
          window.__videoMsgMs.push(performance.now() - t0);
        }
      };
    }
    get onmessage() {
      return super.onmessage;
    }
  };
}

/**
 * 텔레메트리 화면 반영 (REQ-PERF-001, STP TC-PERF-001-01): 상태 패널 차량 섹션의 data-seq가 바뀌면, 그 변경이 들어간
 * 화면 프레임의 requestAnimationFrame 시각(그리기 직전, 벽시계 ms)을 window.__telemetryShown에 쌓는다.
 * 시계는 다른 init 스크립트가 Date.now를 옮기기 전의 것을 쓴다(smoke --clock-skew). 그러려면 그 스크립트보다 먼저 넣는다.
 */
export function recordShownTelemetry() {
  const now = Date.now.bind(Date);
  window.__telemetryShown = [];
  new MutationObserver(() => {
    const seq = Number(document.querySelector('[data-testid="vehicle"]')?.dataset.seq);
    if (!Number.isInteger(seq)) return;
    requestAnimationFrame(() => {
      if (window.__telemetryShown.at(-1)?.seq !== seq) window.__telemetryShown.push({ seq, at: now() });
    });
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-seq"] });
}

/**
 * 텔레메트리 송신 → HMI 화면 반영 지연 (REQ-PERF-001). sent는 SIM 한 번 실행에서 보낸 순서의 {seq, ts}(ts = 헤더 timestamp,
 * SIM 송신 시각 ms), shown은 recordShownTelemetry가 남긴 {seq, at}. 보낸 것마다 그 seq 이상이 처음 화면에 나온 시각까지를
 * 잰다: 한 화면 프레임 안에 다음 텔레메트리가 와서 덮인 seq는 덮은 쪽이 나온 시각으로 센다(위로 어림). 측정이 끝날 때
 * 아직 화면에 안 나온 끝부분은 뺀다. 순위는 최근접(nearest rank). 같은 PC의 벽시계 두 개를 빼므로 한 PC에서만 의미 있다.
 */
export function telemetryLatency(sent, shown) {
  const shownSeqs = new Set(shown.map((s) => s.seq));
  const ms = [];
  let covered = 0;
  let j = 0;
  for (const s of sent) {
    while (j < shown.length && shown[j].seq < s.seq) j++;
    if (j === shown.length) break;
    ms.push(shown[j].at - s.ts);
    if (!shownSeqs.has(s.seq)) covered += 1;
  }
  ms.sort((a, b) => a - b);
  const rank = (p) => (ms.length ? ms[Math.ceil(p * ms.length) - 1] : null);
  return { samples: ms.length, p50: rank(0.5), p95: rank(0.95), max: ms.at(-1) ?? null, covered };
}
