"""탐지기 자리(ADR-004)와 DETECTION 송신 규칙(ICD 6.2).

탐지기는 프레임 하나에서 객체를 찾아 `RawObject`로 돌려줄 뿐이다. 신뢰도 반올림·임계값·클래스 매핑·박스 자르기·개수 상한은
탐지기 밖의 `to_detection`이 한다. 그래서 탐지기를 바꿔도(부트캠프 모델) 송신 규칙은 그대로다.
"""
from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

from ugvc_proto.detection import CONFIDENCE_SCALE, MAX_OBJECTS, ClassId, DetectedObject, Detection

from ugvc_det.frames import JpegFrame

CONFIDENCE_THRESHOLD_LSB = 5000  # 0.5 (REQ-AI-004). 반올림한 값이 이 값 미만이면 보내지 않는다


@dataclass(frozen=True)
class RawObject:
    """탐지기가 낸 객체. 박스는 그 프레임의 픽셀 좌표(좌상단 x, y와 너비 w, 높이 h), 신뢰도는 0~1이다."""
    class_id: int
    confidence: float
    x: float
    y: float
    w: float
    h: float


class Detector(Protocol):
    """교체 가능한 탐지기 자리 (ADR-004). 박스는 `frame`의 크기를 기준으로 낸다."""

    def detect(self, frame_id: int, frame: JpegFrame) -> Sequence[RawObject]: ...


def _round_half_up(v: float) -> int:
    return math.floor(v + 0.5)


def confidence_lsb(confidence: float) -> int:
    """신뢰도(0~1)를 LSB(0.0001)로 반올림한다. 먼저 0~1로 잘라 넘침이 없다 (ICD 6.2: 반올림이 임계값보다 먼저)."""
    return _round_half_up(min(max(confidence, 0.0), 1.0) * CONFIDENCE_SCALE)


def _class_id(raw: int) -> int:
    try:
        return int(ClassId(raw))
    except ValueError:
        return int(ClassId.UNKNOWN)


def _clamp(v: float, hi: int) -> float:
    return min(max(v, 0.0), float(hi))


def _clip_box(o: RawObject, img_w: int, img_h: int) -> tuple[int, int, int, int] | None:
    """가장자리를 이미지 안으로 자르고 정수 픽셀로 반올림한다. 자른 뒤 너비나 높이가 0이면 None.

    경계가 정수라 "자른 뒤 반올림"은 "반올림 뒤 자름"과 같다. 먼저 자르므로 x + w가 inf로 넘쳐도 반올림이 실패하지 않는다.
    """
    x0 = _round_half_up(_clamp(o.x, img_w))
    y0 = _round_half_up(_clamp(o.y, img_h))
    x1 = _round_half_up(_clamp(o.x + o.w, img_w))
    y1 = _round_half_up(_clamp(o.y + o.h, img_h))
    if x1 - x0 <= 0 or y1 - y0 <= 0:
        return None
    return x0, y0, x1 - x0, y1 - y0


def to_detection(frame_id: int, capture_ts: int, frame: JpegFrame, raw: Sequence[RawObject]) -> Detection:
    """탐지기 출력을 ICD 6.2 규칙대로 DETECTION으로 바꾼다. 객체가 없어도 count 0인 결과를 돌려준다.

    신뢰도는 LSB(0.0001)로 반올림한 뒤에 임계값과 비교한다(0.49996은 5000이 되어 남는다). 신뢰도 내림차순,
    같으면 탐지기가 낸 순서(안정 정렬)로 두고 앞 32개만 남긴다.
    """
    kept: list[DetectedObject] = []
    for o in raw:
        if not all(math.isfinite(v) for v in (o.confidence, o.x, o.y, o.w, o.h)):
            continue  # 탐지기 경계: 유한하지 않은 값은 객체를 버린다
        conf = confidence_lsb(o.confidence)
        if conf < CONFIDENCE_THRESHOLD_LSB:
            continue
        box = _clip_box(o, frame.width, frame.height)
        if box is None:
            continue
        kept.append(DetectedObject(_class_id(o.class_id), conf, *box))
    kept.sort(key=lambda d: -d.confidence)
    return Detection(frame_id, capture_ts, frame.width, frame.height, tuple(kept[:MAX_OBJECTS]))
