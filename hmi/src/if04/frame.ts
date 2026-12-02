// IF-04 영상 메시지 경계 검증 (ICD 8.2, REQ-HMI-008). 디코드 전 규칙 1~3만 여기서 본다.
// 규칙 4(브라우저가 JPEG를 디코드하지 못함)는 디코드가 끝난 뒤 state/video.ts가 센다.

export const FRAME_HEADER_BYTES = 12; // frame_id u32 + capture_ts u64 (BE)
export const FRAME_MIN_BYTES = 16; // 헤더 12 + JPEG 시작·끝 표식 4
export const FRAME_MAX_BYTES = 1_048_576; // 1 MiB

/** 같은 프레임의 IF-03 detection과 짝을 짓는 열쇠 (ICD 8.3: 둘 다 같아야 짝) */
export interface FrameKey {
  frameId: number;
  captureTs: number; // u64를 double로 (IF-03 JSON의 capture_ts와 같은 값)
}

export interface FrameMessage extends FrameKey {
  jpeg: Uint8Array<ArrayBuffer>; // 헤더 뒤 나머지 전체
}

/**
 * 받은 메시지 하나. 텍스트(규칙 1), 길이 16B 미만·1MiB 초과(규칙 2), SOI가 아님(규칙 3)이면 null(폐기).
 * capture_ts는 상위 32비트 × 2^32 + 하위 32비트로 바꾼다: 곱은 정확하고 더하기에서 한 번만 반올림하므로
 * 정확한 u64 값에 가장 가까운 double이다(ICD 8.2, IF-03 JSON을 double로 읽은 값과 같다)
 */
export function parseFrame(data: unknown): FrameMessage | null {
  if (!(data instanceof ArrayBuffer)) return null; // 텍스트(string) 등
  if (data.byteLength < FRAME_MIN_BYTES || data.byteLength > FRAME_MAX_BYTES) return null;
  const v = new DataView(data);
  if (v.getUint8(FRAME_HEADER_BYTES) !== 0xff || v.getUint8(FRAME_HEADER_BYTES + 1) !== 0xd8) return null;
  return {
    frameId: v.getUint32(0, false),
    captureTs: v.getUint32(4, false) * 2 ** 32 + v.getUint32(8, false),
    jpeg: new Uint8Array(data, FRAME_HEADER_BYTES),
  };
}

export const sameFrame = (a: FrameKey, b: FrameKey): boolean => a.frameId === b.frameId && a.captureTs === b.captureTs;
