"""결정적 스텁 탐지기 (ADR-004). 결과는 영상 내용이 아니라 frame_id만으로 정한다.

PERIOD프레임(10Hz에서 5초)마다 같은 패턴을 되풀이한다. 패턴은 DET → GW → HMI 전 구간을 지나도록 짠다.
  - 객체 없음(count 0) 구간이 있고, 표 6-3의 클래스가 모두 나온다(class_id 9는 표에 없어 UNKNOWN으로 간다)
  - 신뢰도 0.30 객체는 임계값 미만이라 DETECTION에 실리지 않아야 한다
  - 모든 클래스가 1.0초(10프레임) 넘게 사라졌다 다시 나타난다(SRS 표 3-1 신규 표적)
박스 좌표는 640 × 480 프레임 기준이다. `tools/gen_det_frames.py`가 같은 패턴을 영상 프레임에 그린다.
패턴을 바꾸면 시연 점검 `hmi/e2e/smoke.mjs`의 `stubBoxCount`(프레임별 박스 수 기대값)도 함께 고친다.
"""
from __future__ import annotations

from collections.abc import Sequence

from ugvc_proto.detection import ClassId

from ugvc_det.detector import RawObject
from ugvc_det.frames import JpegFrame

PERIOD = 50  # frame_id % PERIOD = k

UNLISTED_CLASS = 9  # 표 6-3에 없는 클래스 (UNKNOWN으로 가야 한다)


def pattern(k: int) -> tuple[RawObject, ...]:
    """패턴의 k번째 프레임(0 <= k < PERIOD)에 있는 객체."""
    if 10 <= k <= 24:
        return (
            RawObject(ClassId.PERSON, 0.91, 80 + 12 * (k - 10), 140, 60, 160),
            RawObject(ClassId.VEHICLE, 0.30, 400, 300, 120, 80),  # 임계값 미만
        )
    if 30 <= k <= 44:
        return (
            RawObject(ClassId.VEHICLE, 0.82, 360 - 8 * (k - 30), 260, 140, 90),
            RawObject(ClassId.ARMORED_VEHICLE, 0.67, 60, 300, 160, 100),
            RawObject(UNLISTED_CLASS, 0.55, 600, 60, 70, 70),  # 오른쪽이 이미지 밖: 너비 40으로 잘린다
        )
    return ()


class StubDetector:
    def detect(self, frame_id: int, frame: JpegFrame) -> Sequence[RawObject]:
        return pattern(frame_id % PERIOD)
