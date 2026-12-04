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
