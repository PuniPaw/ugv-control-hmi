"""DET 송신 규칙 (ICD 6.2): 탐지기 출력을 DETECTION으로 바꾸는 `to_detection`."""
from ugvc_det.detector import RawObject, to_detection
from ugvc_det.frames import JpegFrame

FRAME = JpegFrame(b"\xff\xd8\xff\xd9", 640, 480)


def _det(raw):
    return to_detection(7, 1_700_000_000_000, FRAME, raw)


def _obj(conf=0.9, class_id=0, x=10, y=10, w=20, h=20):
    return RawObject(class_id, conf, x, y, w, h)


def test_REQ_AI_004_empty_result_is_count_0():
    d = _det([])
    assert d.objects == ()
    assert (d.frame_id, d.capture_ts, d.img_w, d.img_h) == (7, 1_700_000_000_000, 640, 480)
    assert len(d.to_payload()) == 17  # 객체가 없어도 보낸다


def test_REQ_AI_004_confidence_rounded_before_threshold():
    d = _det([_obj(0.49996), _obj(0.49994), _obj(0.5), _obj(0.0)])
    assert [o.confidence for o in d.objects] == [5000, 5000]  # 0.49996 -> 5000 남음, 0.49994 -> 4999 버림
    assert _det([_obj(0.915)]).objects[0].confidence == 9150
    assert _det([_obj(1.5)]).objects[0].confidence == 10000  # 상한 10000


def test_REQ_AI_004_keeps_top_32_by_confidence_ties_by_order():
    raw = [_obj(0.6, x=i) for i in range(30)]          # 같은 신뢰도 30개 (x로 탐지기 순서 표시)
    raw += [_obj(0.9, x=100), _obj(0.8, x=101), _obj(0.7, x=102)]
    d = _det(raw)
    assert len(d.objects) == 32
    assert [o.x for o in d.objects[:3]] == [100, 101, 102]  # 신뢰도 내림차순
    assert [o.x for o in d.objects[3:]] == list(range(29))   # 같으면 탐지기가 낸 순서, 마지막 하나(x=29)가 잘린다
    assert [o.x for o in _det([_obj(0.7, x=1), _obj(0.7, x=2)]).objects] == [1, 2]


def test_REQ_AI_004_unknown_class_maps_to_255():
    d = _det([_obj(class_id=9), _obj(class_id=2), _obj(class_id=255), _obj(class_id=-1)])
    assert [o.class_id for o in d.objects] == [255, 2, 255, 255]  # 순서는 그대로(신뢰도 같음)


def test_REQ_AI_004_box_clipped_to_image_and_zero_size_dropped():
    d = _det([
        _obj(x=600, y=60, w=70, h=70),      # 오른쪽이 밖: 너비 40
        _obj(x=-10, y=-5, w=30, h=20),      # 왼쪽 위가 밖: (0,0,20,15)
        _obj(x=640, y=10, w=10, h=10),      # 전부 밖: 너비 0 -> 버림
        _obj(x=10, y=10, w=0.3, h=20),      # 반올림하면 너비 0 -> 버림
        _obj(x=10.5, y=10.4, w=19.6, h=20.2),  # 가장자리 반올림: x 11..30, y 10..31
        _obj(x=0, y=0, w=1e9, h=1e9),       # 이미지 전체
    ])
    assert [(o.x, o.y, o.w, o.h) for o in d.objects] == [
        (600, 60, 40, 70), (0, 0, 20, 15), (11, 10, 19, 21), (0, 0, 640, 480)]
    for o in d.objects:  # ICD 범위: x <= img_w-1, 1 <= w <= img_w-x
        assert 0 <= o.x <= 639 and 1 <= o.w <= 640 - o.x and 0 <= o.y <= 479 and 1 <= o.h <= 480 - o.y


def test_REQ_AI_004_image_size_from_jpeg():
    small = JpegFrame(b"", 320, 200)
    d = to_detection(0, 1, small, [_obj(x=300, y=190, w=100, h=100)])
    assert (d.img_w, d.img_h) == (320, 200)
    assert [(o.x, o.y, o.w, o.h) for o in d.objects] == [(300, 190, 20, 10)]  # 박스는 JPEG 크기 기준으로 자른다


def test_REQ_AI_004_overflowing_detector_values_do_not_stop_detection():
    """1차 리뷰 지적 5: 유한하지만 곱하거나 더하면 넘치는 값(1e305 × 10000, 1e308 + 1e308)도 예외 없이 처리한다."""
    d = _det([
        _obj(conf=1e305),                    # 1.0으로 잘림 → 10000
        _obj(x=1e308, y=10, w=1e308, h=10),         # 오른쪽 밖 → 너비 0이라 버림
        _obj(x=-1e308, y=-1e308, w=1e308, h=1e308),  # 왼쪽 위 밖 → 너비·높이 0이라 버림
        _obj(x=10, y=10, w=1e308, h=1e308),         # 오른쪽 아래가 넘침 → 이미지 끝까지
    ])
    assert [(o.confidence, o.x, o.y, o.w, o.h) for o in d.objects] == [
        (10000, 10, 10, 20, 20), (9000, 10, 10, 630, 470)]
