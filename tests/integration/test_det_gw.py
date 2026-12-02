"""DET → GW 탐지 경로 (REQ-AI-004, ICD 6.2·7.1 detection). 실제 GW와 실제 DET(`python -m ugvc_det`)를 띄운다."""
import asyncio
import json
import subprocess
import sys
import time

import websockets

from conftest import REPO, ws_url

sys.path.insert(0, str(REPO / "detector"))  # 시험 PC의 PYTHONPATH에 detector가 없어도 기대값을 만들 수 있게

from ugvc_det.detector import to_detection
from ugvc_det.frames import JpegFrame
from ugvc_det.stub import StubDetector
from ugvc_proto.detection import ClassId

FRAMES = 40  # 4초: 스텁 패턴(50프레임)의 객체 있는 구간 둘(10~24, 30~44)이 모두 들어온다


def _expected_json(frame_id: int) -> list[dict]:
    """스텁이 낸 결과를 GW가 IF-03으로 중계하는 모양(class 이름, conf = LSB / 1e4)으로 쓴 기대값."""
    frame = JpegFrame(b"", 640, 480)
    det = to_detection(frame_id, 0, frame, StubDetector().detect(frame_id, frame))
    return [{"class": ClassId(o.class_id).name, "conf": o.confidence / 1e4, "x": o.x, "y": o.y, "w": o.w, "h": o.h}
            for o in det.objects]


def test_REQ_AI_004_det_detections_relayed_by_gw(gateway):
    async def collect():
        async with websockets.connect(ws_url(gateway)) as ws:  # 접속을 먼저 해서 frame_id 0부터 받는다
            proc = subprocess.Popen(
                [sys.executable, "-m", "ugvc_det", "--gw-port", str(gateway.detector_port), "--video-port", "0"],
                cwd=REPO / "detector", env={"PYTHONPATH": f"{REPO / 'python'}:{REPO / 'detector'}", "PATH": "/usr/bin:/bin"},
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                msgs, deadline = [], time.monotonic() + 8.0
                while time.monotonic() < deadline and sum(m["type"] == "detection" for m in msgs) < FRAMES:
                    msgs.append(json.loads(await asyncio.wait_for(ws.recv(), deadline - time.monotonic())))
                # stats는 1Hz: 마지막 detection 뒤에 한 번 더 받아 오류·유실 계수를 읽는다
                stats_deadline = time.monotonic() + 3.0
                while time.monotonic() < stats_deadline and not any(
                        m["type"] == "stats" and m["data"]["source"] == "DETECTOR" and m["data"]["rx_count"] >= FRAMES
                        for m in msgs):
                    msgs.append(json.loads(await asyncio.wait_for(ws.recv(), stats_deadline - time.monotonic())))
                return msgs, proc
            finally:
                proc.terminate()
                proc.wait(timeout=5)

    msgs, proc = asyncio.run(collect())
    assert proc.returncode is not None and proc.returncode in (0, -15), proc.stderr.read()
    dets = [m["data"] for m in msgs if m["type"] == "detection"]
    assert len(dets) >= FRAMES
    assert [d["frame_id"] for d in dets] == list(range(len(dets)))   # frame_id는 0부터 연속
    assert all(d["img_w"] == 640 and d["img_h"] == 480 for d in dets)
    ts = [d["capture_ts"] for d in dets]
    assert ts == sorted(ts) and 0.8 < (ts[-1] - ts[0]) / (len(ts) - 1) / 100 < 1.2  # 평균 100ms 간격
    for fid in (3, 15, 35):  # count 0, PERSON(임계값 미만 VEHICLE은 없음), VEHICLE·ARMORED_VEHICLE·UNKNOWN(잘림)
        assert dets[fid]["objects"] == _expected_json(fid), fid
    assert dets[3]["objects"] == [] and len(dets[15]["objects"]) == 1 and len(dets[35]["objects"]) == 3
    detector_links = [m["data"]["state"] for m in msgs if m["type"] == "link_status" and m["data"]["source"] == "DETECTOR"]
    assert detector_links and detector_links[-1] == "CONNECTED"
    stats = [m["data"] for m in msgs if m["type"] == "stats" and m["data"]["source"] == "DETECTOR"][-1]
    assert stats["lost_count"] == 0 and not any(stats["errors"].values()), stats
