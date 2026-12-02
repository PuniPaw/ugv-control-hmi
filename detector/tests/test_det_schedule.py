"""프레임 주기와 frame_id (ICD 6.2): 가짜 시계로 `app.run`을 돌린다."""
import asyncio
import json
import struct

import pytest

from ugvc_proto.detection import Detection
from ugvc_proto.frame import HEADER_SIZE, MsgType, check_frame, decode_header
from ugvc_det.app import DEFAULT_FRAMES, UdpSender, run
from ugvc_det.detector import to_detection
from ugvc_det.frames import FrameSource
from ugvc_det.stub import StubDetector

EPOCH0 = 1_794_729_600_000


class FakeTime:
    """sleep이 가짜 시계를 앞으로 보낸다. `stalls[i]`는 i번째 sleep이 더 걸리는 시간(초) — 이벤트 루프가 늦은 상황."""

    def __init__(self, stalls: dict[int, float] | None = None):
        self.now = 1000.0
        self.calls = 0
        self.stalls = stalls or {}

    def clock(self) -> float:
        return self.now

    def epoch_ms(self) -> int:
        return EPOCH0 + round((self.now - 1000.0) * 1000)

    async def sleep(self, d: float) -> None:
        self.now += d + self.stalls.get(self.calls, 0.0)
        self.calls += 1


def _run(count: int, stalls=None):
    t = FakeTime(stalls)
    datagrams: list[bytes] = []
    videos: list[bytes] = []
    sent = asyncio.run(run(FrameSource(DEFAULT_FRAMES), StubDetector(), datagrams.append, videos.append,
                           count=count, clock=t.clock, epoch_ms=t.epoch_ms, sleep=t.sleep))
    assert sent == count
    return datagrams, videos


def _decode(datagram: bytes):
    h = decode_header(datagram)
    assert h.msg_type == MsgType.DETECTION
    det = Detection.from_payload(datagram[HEADER_SIZE:-2])
    assert det is not None
    return h, det


def test_REQ_AI_004_frames_every_100ms_from_frame_id_0():
    datagrams, videos = _run(12)
    assert len(datagrams) == len(videos) == 12  # 프레임마다 DETECTION 1개와 영상 1개
    frames = FrameSource(DEFAULT_FRAMES)
    for i, (dg, video) in enumerate(zip(datagrams, videos)):
        h, det = _decode(dg)
        assert isinstance(check_frame(dg, {MsgType.DETECTION: len(dg) - 20}), tuple)  # sync·CRC 등 수신 검증 통과
        assert (det.frame_id, h.seq) == (i, i)                        # frame_id와 DETECTION seq는 0부터 따로 센다
        assert det.capture_ts == EPOCH0 + 100 * i                     # 주입한 시계로 100ms마다
        vid_frame_id, vid_ts = struct.unpack_from(">IQ", video)
        assert (vid_frame_id, vid_ts) == (det.frame_id, det.capture_ts)  # 같은 프레임: 같은 키
        jpeg = frames.next()
        assert video[12:] == jpeg.jpeg and (det.img_w, det.img_h) == (jpeg.width, jpeg.height)
        assert det == to_detection(i, det.capture_ts, jpeg, StubDetector().detect(i, jpeg))  # 스텁 기대값


def test_REQ_AI_004_late_periods_skipped_without_frame_id():
    # 3번째 sleep(프레임 2와 3 사이)이 0.55초 늦게 끝난다
    datagrams, videos = _run(8, stalls={2: 0.55})
    dets = [_decode(dg)[1] for dg in datagrams]
    assert [d.frame_id for d in dets] == list(range(8))               # 건너뛴 주기는 frame_id를 쓰지 않는다
    gaps = [b.capture_ts - a.capture_ts for a, b in zip(dets, dets[1:])]
    assert gaps == [100, 100, 650, 100, 100, 100, 100]                # 몰아 보내지 않고 지금부터 다시 100ms
    assert [struct.unpack_from(">I", v)[0] for v in videos] == list(range(8))


class _FlakySocket:
    def __init__(self):
        self.fail = False
        self.sent = 0

    def sendto(self, data, addr):
        if self.fail:
            raise OSError(101, "Network is unreachable")
        self.sent += 1


def test_REQ_AI_004_send_error_does_not_stop_frames(capsys):
    t = FakeTime()
    sock = _FlakySocket()
    videos: list[bytes] = []
    base_publish = videos.append

    def publish(msg):  # 프레임 4~7의 IF-02 송신이 실패한다. IF-04는 영향이 없어야 한다
        sock.fail = 3 <= len(videos) < 7
        base_publish(msg)

    sent = asyncio.run(run(FrameSource(DEFAULT_FRAMES), StubDetector(), UdpSender(sock, ("127.0.0.1", 1)), publish,
                           count=10, clock=t.clock, epoch_ms=t.epoch_ms, sleep=t.sleep))
    assert sent == 10 and len(videos) == 10  # 멈추지 않고 영상은 계속 나간다
    events = [json.loads(line)["type"] for line in capsys.readouterr().out.splitlines()]
    assert events == ["send_error", "send_ok"]  # 실패가 시작될 때와 회복될 때 한 줄씩
