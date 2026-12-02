"""DETECTION (msg_type 0x02, payload 17 + 11 × count, DET → GW) — ICD 6.2.

DET가 프레임 하나에서 찾은 객체 목록이다. 값은 ICD 정수 LSB 그대로다 (ADR-002).
"""
from __future__ import annotations

import struct
from dataclasses import dataclass
from enum import IntEnum

MAX_OBJECTS = 32  # count 0 ~ 32 (REQ-AI-004)
OBJECT_SIZE = 11
HEADER_SIZE = 17
CONFIDENCE_SCALE = 10000  # confidence LSB 0.0001

_HEAD = struct.Struct(">IQHHB")    # frame_id u32 | capture_ts u64 | img_w u16 | img_h u16 | count u8
_OBJECT = struct.Struct(">BHHHHH")  # class_id u8 | confidence u16 | x u16 | y u16 | w u16 | h u16
assert _HEAD.size == HEADER_SIZE and _OBJECT.size == OBJECT_SIZE


class ClassId(IntEnum):
    """표 6-3 (TBD-02: 부트캠프 모델 확정 후 갱신)."""
    PERSON = 0
    VEHICLE = 1
    ARMORED_VEHICLE = 2
    UNKNOWN = 255


def payload_size(count: int) -> int:
    return HEADER_SIZE + OBJECT_SIZE * count


@dataclass(frozen=True)
class DetectedObject:
    class_id: int
    confidence: int  # 0.0001 단위
    x: int           # px, 박스 좌상단
    y: int
    w: int
    h: int


@dataclass(frozen=True)
class Detection:
    frame_id: int
    capture_ts: int  # Unix epoch ms
    img_w: int
    img_h: int
    objects: tuple[DetectedObject, ...] = ()

    def to_payload(self) -> bytes:
        head = _HEAD.pack(self.frame_id, self.capture_ts, self.img_w, self.img_h, len(self.objects))
        return head + b"".join(
            _OBJECT.pack(o.class_id, o.confidence, o.x, o.y, o.w, o.h) for o in self.objects)

    @classmethod
    def from_payload(cls, payload: bytes) -> "Detection | None":
        """payload 길이가 17 + 11 × count와 맞지 않으면 None. 값 범위는 검사하지 않는다."""
        if len(payload) < HEADER_SIZE or len(payload) != payload_size(payload[HEADER_SIZE - 1]):
            return None
        frame_id, capture_ts, img_w, img_h, _ = _HEAD.unpack_from(payload)
        objects = tuple(DetectedObject(*f) for f in _OBJECT.iter_unpack(payload[HEADER_SIZE:]))
        return cls(frame_id, capture_ts, img_w, img_h, objects)
