"""IF-04 서버 (ICD 8.1): 실제 소켓과 이벤트 루프로 확인한다."""
import asyncio
import socket
import struct
import time

import pytest
import websockets
from websockets.exceptions import InvalidStatus

from ugvc_proto.detection import Detection
from ugvc_proto.frame import HEADER_SIZE, decode_header
from ugvc_det.app import DEFAULT_FRAMES, UdpSender, run
from ugvc_det.frames import FrameSource
from ugvc_det.stub import StubDetector
from ugvc_det.video import VideoServer, video_message

HANDSHAKE = (b"GET /video HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
             b"Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n")


async def _with_server(body, **kw):
    server = VideoServer("127.0.0.1", 0, **kw)
    await server.start()
    try:
        return await body(server)
    finally:
        await server.stop()


def _url(server, path="/video"):
    return f"ws://127.0.0.1:{server.port}{path}"


async def _settle():
    await asyncio.sleep(0.15)


def test_REQ_AI_005_other_path_404():
    async def body(server):
        for path in ("/", "/ws", "/video2", "/videos/x"):
            with pytest.raises(InvalidStatus) as e:
                await websockets.connect(_url(server, path))
            assert e.value.response.status_code == 404
        async with websockets.connect(_url(server, "/video?token=1")) as ws:  # 쿼리는 무시하고 경로만 비교한다
            server.publish(video_message(1, 2, b"\xff\xd8\xff\xd9"))
            assert (await asyncio.wait_for(ws.recv(), 2))[12:] == b"\xff\xd8\xff\xd9"
    asyncio.run(_with_server(body))


def test_REQ_AI_005_fifth_connection_503_counting_handshaking():
    async def body(server):
        raw = []
        for _ in range(4):  # TCP만 붙고 핸드셰이크를 끝내지 않는 연결 4개가 자리를 차지한다
            s = socket.create_connection(("127.0.0.1", server.port))
            raw.append(s)
        await _settle()
        with pytest.raises(InvalidStatus) as e:
            await websockets.connect(_url(server))
        assert e.value.response.status_code == 503
        raw.pop().close()  # 하나가 나가면 다시 받아들인다
        await _settle()
        async with websockets.connect(_url(server)) as ws:
            server.publish(video_message(5, 6, b"\xff\xd8\xff\xd9"))
            assert struct.unpack_from(">I", await asyncio.wait_for(ws.recv(), 2))[0] == 5
            with pytest.raises(InvalidStatus) as e2:  # 다시 4개가 찼다
                await websockets.connect(_url(server))
            assert e2.value.response.status_code == 503
        for s in raw:
            s.close()
    asyncio.run(_with_server(body))


def test_REQ_AI_005_client_gets_only_frames_after_connect():
    async def body(server):
        for i in range(5):
            server.publish(video_message(i, i, b"\xff\xd8old\xff\xd9"))  # 접속자가 없을 때 낸 프레임
        async with websockets.connect(_url(server)) as ws:
            await _settle()
            with pytest.raises(asyncio.TimeoutError):
                await asyncio.wait_for(ws.recv(), 0.3)  # 지난 프레임은 오지 않는다
            server.publish(video_message(100, 100, b"\xff\xd8new\xff\xd9"))
            msg = await asyncio.wait_for(ws.recv(), 2)
            assert isinstance(msg, bytes) and struct.unpack_from(">I", msg)[0] == 100
    asyncio.run(_with_server(body))


def test_REQ_AI_005_stalled_client_does_not_delay_others_or_detection():
    async def body(server):
        # 핸드셰이크만 하고 읽지 않는 클라이언트
        loop = asyncio.get_running_loop()
        stalled = await loop.run_in_executor(None, socket.create_connection, ("127.0.0.1", server.port))
        stalled.sendall(HANDSHAKE)
        udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        udp.bind(("127.0.0.1", 0))
        udp.setblocking(False)
        recv_times: list[float] = []
        video: list[tuple[int, int, float]] = []
        stop = asyncio.Event()

        async def watch():
            async with websockets.connect(_url(server)) as ws:
                async for msg in ws:
                    fid, ts = struct.unpack_from(">IQ", msg)
                    video.append((fid, ts, time.monotonic()))

        async def read_udp():
            while not stop.is_set():
                try:
                    data = udp.recv(2048)
                except BlockingIOError:
                    await asyncio.sleep(0.005)
                    continue
                recv_times.append(time.monotonic())
                det = Detection.from_payload(data[HEADER_SIZE:-2])
                assert decode_header(data).seq == det.frame_id
                dets.append(det)

        dets: list[Detection] = []
        watcher, reader = asyncio.create_task(watch()), asyncio.create_task(read_udp())
        await _settle()
        started = time.monotonic()
        # 영상 프레임이 크다: 읽지 않는 클라이언트의 소켓 버퍼가 실제로 차게 한다
        big = FrameSource(DEFAULT_FRAMES)
        big._frames = [type(f)(f.jpeg + b"\x00" * 500_000, f.width, f.height) for f in big._frames]  # 시험용으로 키운 프레임
        n = await run(big, StubDetector(), UdpSender(udp, udp.getsockname()), server.publish, count=25)
        elapsed = time.monotonic() - started
        await asyncio.sleep(0.3)
        stop.set()
        await reader
        watcher.cancel()
        stalled.close()
        assert n == 25 and elapsed >= 2.3                                # 10Hz 주기가 유지됐다 (24주기 = 2.4초)
        assert elapsed < 3.2, elapsed                                    # 읽지 않는 HMI 때문에 늦어지지 않았다
        assert [d.frame_id for d in dets] == list(range(25))             # DETECTION은 매 프레임 나왔다
        ids = [v[0] for v in video]
        assert len(ids) >= 22 and ids == sorted(ids)                     # 다른 HMI도 거의 모든 프레임을 받는다 (시작 직후는 접속 시점)
        by_id = {d.frame_id: d.capture_ts for d in dets}
        assert all(ts == by_id[fid] for fid, ts, _ in video)             # 영상과 DETECTION의 frame_id·capture_ts가 같다
        gaps = [b[2] - a[2] for a, b in zip(video, video[1:])]
        assert max(gaps) < 0.35 and server.dropped >= 1                  # 멈춘 쪽만 프레임을 버렸다 (정상 클라이언트는 간격 ~100ms)
    asyncio.run(_with_server(body))


def test_REQ_AI_005_unresponsive_client_closed_by_ping_timeout(capfd):
    async def body(server):
        loop = asyncio.get_running_loop()
        raw = await loop.run_in_executor(None, socket.create_connection, ("127.0.0.1", server.port))
        raw.sendall(HANDSHAKE)
        raw.settimeout(0.1)
        await _settle()
        async with websockets.connect(_url(server)) as responsive:  # 라이브러리가 ping에 자동으로 pong한다
            await asyncio.sleep(0.8)  # 판정 주기 0.2초: ping(0.2) -> close(0.4)
            # 응답하지 않는 연결은 끊겼고, 응답하는 연결은 살아 있다
            def drain_until_closed():
                try:
                    while True:
                        if raw.recv(65536) == b"":
                            return True
                except socket.timeout:
                    return False
                except ConnectionError:
                    return True
            assert await loop.run_in_executor(None, drain_until_closed)
            server.publish(video_message(9, 9, b"\xff\xd8\xff\xd9"))
            assert struct.unpack_from(">I", await asyncio.wait_for(responsive.recv(), 2))[0] == 9
        raw.close()
    asyncio.run(_with_server(body, judge_period_s=0.2))
    assert "ping timeout" in capfd.readouterr().err  # 끊을 때 사유 한 줄
