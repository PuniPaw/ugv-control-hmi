"""ugvc_proto.detection 시험. 벡터는 C++ gateway 시험과 같은 파일이다."""
import json

import pytest

from conftest import VECTORS_DIR
from ugvc_proto.detection import MAX_OBJECTS, DetectedObject, Detection

DETECTIONS = json.loads((VECTORS_DIR / "detection.json").read_text(encoding="utf-8"))["vectors"]


def _from_fields(f: dict) -> Detection:
    return Detection(f["frame_id"], f["capture_ts"], f["img_w"], f["img_h"],
                     tuple(DetectedObject(o["class_id"], o["confidence"], o["x"], o["y"], o["w"], o["h"])
                           for o in f["objects"]))


@pytest.mark.parametrize("v", DETECTIONS, ids=[v["name"] for v in DETECTIONS])
def test_REQ_QUAL_001_detection_matches_vector(v):
    d = _from_fields(v["fields"])
    payload = bytes.fromhex(v["payload_hex"])
    assert d.to_payload() == payload
    assert Detection.from_payload(payload) == d


def test_REQ_QUAL_001_detection_length_must_match_count():
    one = Detection(1, 2, 640, 480, (DetectedObject(0, 9000, 1, 2, 3, 4),)).to_payload()
    assert Detection.from_payload(b"") is None
    assert Detection.from_payload(one[:16]) is None
    assert Detection.from_payload(one[:-1]) is None
    assert Detection.from_payload(one + b"\x00") is None
    assert Detection.from_payload(one[:16] + b"\x02" + one[17:]) is None  # count 2인데 객체 1개
    assert len(Detection(0, 0, 1, 1, (DetectedObject(0, 0, 0, 0, 1, 1),) * MAX_OBJECTS).to_payload()) == 369
