"""DET 실행 본체: 10Hz로 프레임을 하나씩 내고, 프레임마다 DETECTION(IF-02, UDP)과 영상(IF-04, WebSocket)을 보낸다.

사용:
    python3 -m ugvc_det                         # DETECTION은 GW 127.0.0.1:15002로, 영상은 ws://127.0.0.1:8081/video로, 10Hz 무한
    python3 -m ugvc_det --count 100 -v          # 프레임 100개 뒤 종료, 프레임마다 한 줄 출력

표준출력은 JSON 한 줄씩(송신 오류 send_error / send_ok, -v일 때 frame). 배너와 IF-04 연결 끊김은 표준오류에 쓴다.
송신이 실패해도 DET는 멈추지 않는다.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import signal
import socket
import sys
import time
from collections.abc import Awaitable, Callable
from pathlib import Path

from ugvc_proto.frame import MsgType, encode_frame

from ugvc_det.detector import Detector, to_detection
from ugvc_det.frames import FrameSource
from ugvc_det.schedule import Schedule
from ugvc_det.stub import StubDetector
from ugvc_det.video import VideoServer, video_message

GW_DETECTOR_PORT = 15002  # IF-02. GW는 DETECTION을 이 포트로 받는다
FRAME_PERIOD_S = 0.1      # 10Hz (ICD 6.2)
DEFAULT_FRAMES = Path(__file__).resolve().parents[2] / "testdata" / "video" / "stub"


def _emit(obj: dict) -> None:
    print(json.dumps(obj), flush=True)


def _epoch_ms() -> int:
    return time.time_ns() // 1_000_000


class UdpSender:
    """GW로 보내는 송신. OSError가 나도 기록만 하고 넘긴다. 기록은 실패가 시작될 때와 회복될 때만 한 줄씩 쓴다."""

    def __init__(self, sock: socket.socket, gw_addr: tuple[str, int]):
        self._sock, self._addr, self._failing = sock, gw_addr, False

    def __call__(self, datagram: bytes) -> None:
        try:
            self._sock.sendto(datagram, self._addr)
        except OSError as e:
            if not self._failing:
                self._failing = True
                _emit({"type": "send_error", "errno": e.errno, "error": str(e)})
            return
        if self._failing:
            self._failing = False
            _emit({"type": "send_ok"})


async def run(source: FrameSource, detector: Detector, send_datagram: Callable[[bytes], None],
              publish: Callable[[bytes], None], *, count: int | None = None, verbose: bool = False,
              stop: asyncio.Event | None = None, period_s: float = FRAME_PERIOD_S,
              clock: Callable[[], float] = time.monotonic, epoch_ms: Callable[[], int] = _epoch_ms,
              sleep: Callable[[float], Awaitable[None]] = asyncio.sleep) -> int:
    """프레임을 낸다. 낸 프레임 수를 돌려준다. `stop`이 켜지거나 `count`개를 내면 끝난다.

    예정 시각 기준으로 10Hz를 지키되, 한 주기 넘게 늦으면 밀린 몫을 몰아 내지 않고 지금부터 다시 잰다.
    건너뛴 주기는 frame_id를 쓰지 않는다 (ICD 6.2). 송신(UDP)과 publish는 기다리지 않는다.
    """
    schedule = Schedule(clock(), period_s)
    sent = 0  # 낸 프레임 수. frame_id와 DETECTION seq는 둘 다 0부터 프레임마다 1씩이라 이 값의 u32 순환과 같다
    while (stop is None or not stop.is_set()) and (count is None or sent < count):
        now = clock()
        if now < schedule.due:
            await sleep(min(schedule.due - now, 0.1))  # 0.1s마다 stop을 확인한다
            continue
        frame_id = seq = sent & 0xFFFFFFFF
        frame = source.next()
        capture_ts = epoch_ms()
        detection = to_detection(frame_id, capture_ts, frame, detector.detect(frame_id, frame))
        send_datagram(encode_frame(MsgType.DETECTION, seq, epoch_ms(), detection.to_payload()))
        publish(video_message(frame_id, capture_ts, frame.jpeg))
        if verbose:
            _emit({"type": "frame", "frame_id": frame_id, "capture_ts": capture_ts, "count": len(detection.objects)})
        sent += 1
        schedule.advance(now)
    return sent


def _resolve(host: str, port: int) -> tuple[str, int]:
    """GW 주소를 시작 때 한 번 IPv4로 해석한다. 실행 중 이름 해석 실패로 송신이 죽지 않게 한다."""
    return socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_DGRAM)[0][4][:2]


async def _amain(a: argparse.Namespace, source: FrameSource, gw_addr: tuple[str, int]) -> int:
    server = VideoServer(a.video_host, a.video_port)
    await server.start()
    print(f"IF-04 ws://{a.video_host}:{server.port}/video", file=sys.stderr, flush=True)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()

    def on_signal(sig: int) -> None:
        """첫 신호는 정상 종료(stop), 두 번째 신호는 기본 동작으로 바로 끝낸다 (1차 리뷰 지적 4)."""
        if stop.is_set():
            loop.remove_signal_handler(sig)
            signal.raise_signal(sig)
        stop.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, on_signal, sig)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.setblocking(False)
        try:
            return await run(source, StubDetector(), UdpSender(sock, gw_addr), server.publish,
                             count=a.count, verbose=a.verbose, stop=stop)
        finally:
            await server.stop()


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python3 -m ugvc_det", description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--gw-host", default="127.0.0.1", help="DETECTION을 보낼 GW 주소")
    p.add_argument("--gw-port", type=int, default=GW_DETECTOR_PORT, help="GW 탐지 수신 포트 (IF-02)")
    p.add_argument("--video-host", default="127.0.0.1", help="IF-04를 열 주소 (다른 PC의 HMI는 0.0.0.0)")
    p.add_argument("--video-port", type=int, default=8081, help="IF-04 포트 (0이면 OS가 고른다)")
    p.add_argument("--frames", type=Path, default=DEFAULT_FRAMES, help="재생할 JPEG 디렉터리 (이름순, 끝나면 처음부터)")
    p.add_argument("--count", type=int, default=None, help="낼 프레임 개수 (기본: 무한)")
    p.add_argument("-v", "--verbose", action="store_true", help="프레임마다 한 줄 출력")
    a = p.parse_args(argv)
    try:
        gw_addr = _resolve(a.gw_host, a.gw_port)
    except (OSError, UnicodeError) as e:
        p.error(f"GW 주소 {a.gw_host}:{a.gw_port}를 해석할 수 없다: {e}")
    try:
        source = FrameSource(a.frames)
    except (OSError, ValueError) as e:
        p.error(f"프레임을 읽을 수 없다: {e}")
    sent = asyncio.run(_amain(a, source, gw_addr))
    print(f"sent {sent} DETECTION to {a.gw_host}:{a.gw_port}", file=sys.stderr)
