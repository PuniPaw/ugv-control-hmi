// 텔레메트리 송신 → 화면 반영 지연의 짝짓기와 판정 (e2e/telemetryLatency.mjs).
// 측정 도구 자체 시험이라 REQ ID를 달지 않는다(STP 2.7 예외). 요구사항은 시연 점검 TC-PERF-001-01로 추적한다.
import { expect, it } from "vitest";
import { TELEMETRY_P95_LIMIT_MS, telemetryLatency } from "../e2e/telemetryLatency.mjs";

const sent = (n: number) => Array.from({ length: n }, (_, i) => ({ seq: i, ts: 1000 + 100 * i }));

it("telemetry latency pairs each send with the first shown seq at or after it, counts unshown sends older than the limit, and fails a display stall", () => {
  // 짝짓기·덮임·최근접 순위: 1은 2에 덮여 2가 나온 시각으로, 4는 아직 전달 중(읽은 시각까지 50ms)
  const s = [{ seq: 0, ts: 0 }, { seq: 1, ts: 100 }, { seq: 2, ts: 200 }, { seq: 3, ts: 300 }, { seq: 4, ts: 450 }];
  const shown = [{ seq: 0, at: 5 }, { seq: 2, at: 215 }, { seq: 3, at: 320 }];
  expect(telemetryLatency(s, shown, 500)).toEqual({ samples: 4, p50: 15, p95: 115, max: 115, covered: 1, late: 0, inFlight: 1 });

  // 화면 반영이 멈춤: 읽은 시각에 상한보다 오래된 미반영 송신은 readAt − ts로 판정에 들어간다
  // (PR #89 리뷰 지적 1의 재현: 41개 중 끝 10개 미반영을 빼면 p95 5ms로 통과했다)
  const all = sent(41);
  const stalled = all.slice(0, 31).map((x) => ({ seq: x.seq, at: x.ts + 5 }));
  const r = telemetryLatency(all, stalled, all.at(-1)!.ts + 1);
  expect(r).toMatchObject({ samples: 40, late: 9, inFlight: 1, p50: 5 }); // 마지막 1개는 읽기 1ms 전에 보내 아직 전달 중
  expect(r.p95).toBeGreaterThan(TELEMETRY_P95_LIMIT_MS);

  // 경계: 상한과 같은 나이는 아직 전달 중, 1ms 넘으면 반영 안 됨
  expect(telemetryLatency([{ seq: 0, ts: 0 }], [], TELEMETRY_P95_LIMIT_MS)).toMatchObject({ samples: 0, inFlight: 1, p95: null });
  expect(telemetryLatency([{ seq: 0, ts: 0 }], [], TELEMETRY_P95_LIMIT_MS + 1)).toMatchObject({ samples: 1, late: 1, p95: 101 });

  // 표본 없음
  expect(telemetryLatency([], [], 0)).toEqual({ samples: 0, p50: null, p95: null, max: null, covered: 0, late: 0, inFlight: 0 });
});
