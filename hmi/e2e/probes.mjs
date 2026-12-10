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
 * 시계는 옮기지 않은 벽시계다(smoke --clock-skew): Playwright는 init 스크립트끼리의 실행 순서를 정하지 않으므로,
 * 시계를 옮기는 스크립트가 먼저 돌았으면 그것이 남긴 window.__realDateNow를, 아니면 지금의 Date.now를 쓴다.
 * 기록은 window.__readTelemetryShown()으로 읽는다: 기록과 읽은 시각(readAt)을 같은 시계로 한 번에 준다(Node에서 따로
 * 찍으면 그 사이 반영된 송신이 미반영으로 셈). 짝짓기와 판정은 telemetryLatency.mjs.
 */
export function recordShownTelemetry() {
  const now = window.__realDateNow ?? Date.now.bind(Date);
  window.__telemetryShown = [];
  window.__readTelemetryShown = () => ({ shown: window.__telemetryShown.slice(), readAt: now() });
  new MutationObserver(() => {
    const seq = Number(document.querySelector('[data-testid="vehicle"]')?.dataset.seq);
    if (!Number.isInteger(seq)) return;
    requestAnimationFrame(() => {
      if (window.__telemetryShown.at(-1)?.seq !== seq) window.__telemetryShown.push({ seq, at: now() });
    });
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-seq"] });
}

