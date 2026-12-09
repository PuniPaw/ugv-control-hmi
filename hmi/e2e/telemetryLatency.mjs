// 텔레메트리 송신 → HMI 화면 반영 지연의 짝짓기와 판정 기준 (REQ-PERF-001, STP 3.34).
// 시연 점검(smoke.mjs 2단계)과 지연 실측(latency.mjs)이 함께 쓰고, 도구 자체 시험(tests/telemetryLatency.test.ts, STP 2.7 예외)이 고정한다.

/** SRS REQ-PERF-001: p95 상한(ms) */
export const TELEMETRY_P95_LIMIT_MS = 100;
/** 실측(latency.mjs)에서 요구하는 초당 표본 수: SIM 10Hz의 9할. 덜 나오면 송신 기록이나 화면 기록이 끊긴 것 */
export const TELEMETRY_MIN_SAMPLES_PER_S = 9;
/** 시연 점검(smoke.mjs 2단계, 약 4초)에서 요구하는 표본 수 (STP TC-PERF-001-01) */
export const TELEMETRY_SMOKE_MIN_SAMPLES = 30;

/**
 * sent는 SIM 한 번 실행에서 보낸 순서의 {seq, ts}(ts = 헤더 timestamp, SIM 송신 시각 ms), shown은 화면 기록
 * (probes.mjs recordShownTelemetry)의 {seq, at}, readAt은 화면 기록을 읽은 시각(같은 벽시계 ms, probes.mjs __readTelemetryShown)이다.
 * - 보낸 것마다 그 seq 이상이 처음 화면에 나온 시각까지를 잰다. 한 화면 프레임 안에 다음 텔레메트리가 와서 덮인 seq는
 *   덮은 쪽이 나온 시각으로 센다(covered, 위로 어림).
 * - 아직 화면에 안 나온 것: 읽은 시각에 이미 상한(100ms)보다 오래됐으면 readAt − ts를 표본으로 넣는다(late, 실제
 *   지연의 아래 어림이라 상한을 넘는 값으로 판정에 들어간다). 상한 안이면 아직 전달 중이라 뺀다(inFlight).
 * 순위는 최근접(nearest rank): 오름차순 n개 중 ceil(p/100 × n)번째. hmi/src/state/video.ts nearestRank(STP 3.31)와 같은 정의다.
 * 같은 PC의 벽시계 둘을 빼므로 한 PC에서만 의미 있다.
 */
export function telemetryLatency(sent, shown, readAt) {
  const shownSeqs = new Set(shown.map((s) => s.seq));
  const ms = [];
  let covered = 0;
  let late = 0;
  let inFlight = 0;
  let j = 0;
  for (const s of sent) {
    while (j < shown.length && shown[j].seq < s.seq) j++;
    if (j < shown.length) {
      ms.push(shown[j].at - s.ts);
      if (!shownSeqs.has(s.seq)) covered += 1;
    } else if (readAt - s.ts > TELEMETRY_P95_LIMIT_MS) {
      ms.push(readAt - s.ts);
      late += 1;
    } else {
      inFlight += 1;
    }
  }
  ms.sort((a, b) => a - b);
  const rank = (p) => (ms.length ? ms[Math.max(1, Math.ceil((p / 100) * ms.length)) - 1] : null);
  return { samples: ms.length, p50: rank(50), p95: rank(95), max: ms.at(-1) ?? null, covered, late, inFlight };
}
