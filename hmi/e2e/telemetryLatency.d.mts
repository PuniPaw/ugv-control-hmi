// telemetryLatency.mjs의 타입 (vitest 시험이 TypeScript에서 가져다 쓴다)
export declare const TELEMETRY_P95_LIMIT_MS: number;
export declare const TELEMETRY_MIN_SAMPLES_PER_S: number;
export interface TelemetryLatency {
  samples: number;
  p50: number | null;
  p95: number | null;
  max: number | null;
  covered: number;
  late: number;
  inFlight: number;
}
export declare function telemetryLatency(
  sent: readonly { seq: number; ts: number }[],
  shown: readonly { seq: number; at: number }[],
  readAt: number,
): TelemetryLatency;
