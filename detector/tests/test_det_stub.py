"""결정적 스텁 탐지기 (ADR-004)."""
from ugvc_proto.detection import ClassId
from ugvc_det.detector import to_detection
from ugvc_det.frames import JpegFrame
from ugvc_det.stub import PERIOD, StubDetector

FRAME = JpegFrame(b"", 640, 480)


def _sent(frame_id):
    return to_detection(frame_id, 0, FRAME, StubDetector().detect(frame_id, FRAME))


def test_REQ_AI_004_stub_is_deterministic_by_frame_id():
    a, b = StubDetector(), StubDetector()
    other_pixels = JpegFrame(b"\xff\xd8other\xff\xd9", 640, 480)
    for fid in (0, 12, 37, 49, 50, 62, 1_000_037, 0xFFFFFFFF):
        assert a.detect(fid, FRAME) == b.detect(fid, other_pixels)  # 영상 내용과 무관
        assert a.detect(fid, FRAME) == a.detect(fid + PERIOD, FRAME)  # 주기 PERIOD
    assert _sent(11).objects == _sent(11 + PERIOD).objects


def test_REQ_AI_004_stub_pattern_covers_empty_classes_threshold_and_reappearance():
    frames = [_sent(f) for f in range(PERIOD * 3)]
    assert any(not d.objects for d in frames)                       # count 0 구간
    seen = {o.class_id for d in frames for o in d.objects}
    assert seen == {int(c) for c in ClassId}                        # 표 6-3 전부 (class 9는 255로)
    assert all(o.confidence >= 5000 for d in frames for o in d.objects)  # 0.30 객체는 보내지 않는다
    assert any(len(StubDetector().detect(f, FRAME)) > len(d.objects) for f, d in enumerate(frames))  # 버려진 객체가 실제로 있다
    for cls in ClassId:
        present = [any(o.class_id == cls for o in d.objects) for d in frames]
        runs, run = [], 0
        for p in present[present.index(True):]:  # 처음 나타난 뒤부터
            if p:
                if run:
                    runs.append(run)
                run = 0
            else:
                run += 1
        assert runs and all(r > 10 for r in runs), (cls, runs)       # 1.0초(10프레임) 넘게 사라졌다 다시 나타난다
