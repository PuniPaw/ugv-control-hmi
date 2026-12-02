"""IF-04 서버 (ICD 8.1): 실제 소켓과 이벤트 루프로 확인한다."""
import asyncio
import base64
import os
import socket
import struct
import threading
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


def test_REQ_AI_005_other_path_404(capfd):
    async def body(server):
        for path in ("/", "/ws", "/video2", "/videos/x"):
            with pytest.raises(InvalidStatus) as e:
                await websockets.connect(_url(server, path))
            assert e.value.response.status_code == 404
        async with websockets.connect(_url(server, "/video?token=1")) as ws:  # 쿼리는 무시하고 경로만 비교한다
            server.publish(video_message(1, 2, b"\xff\xd8\xff\xd9"))
            assert (await asyncio.wait_for(ws.recv(), 2))[12:] == b"\xff\xd8\xff\xd9"
    asyncio.run(_with_server(body))
    assert capfd.readouterr().err.count("rejected 404") == 4  # 거절도 끊김 사유를 한 줄씩 남긴다 (ICD 8.1)


def test_REQ_AI_005_fifth_connection_503_counting_handshaking(capfd):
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
    assert capfd.readouterr().err.count("rejected 503") == 2  # 거절도 사유를 한 줄씩 남긴다 (ICD 8.1)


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
        # 핸드셰이크만 하고 읽지 않는 클라이언트. 수신 버퍼를 작게 해 첫 프레임부터 DET 송신 큐에 남게 한다
        stalled = socket.socket()
        stalled.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)
        stalled.connect(("127.0.0.1", server.port))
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
        n = await run(FrameSource(DEFAULT_FRAMES), StubDetector(), UdpSender(udp, udp.getsockname()), server.publish, count=25)
        elapsed = time.monotonic() - started
        await asyncio.sleep(0.3)
        stop.set()
        await reader
        watcher.cancel()
        stalled.close()
        assert n == 25 and elapsed >= 2.3                                # 10Hz 주기가 유지됐다 (24주기 = 2.4초)
        assert elapsed < 3.4, elapsed                                    # 읽지 않는 HMI 때문에 늦어지지 않았다 (부하 여유 1.0s)
        assert [d.frame_id for d in dets] == list(range(25))             # DETECTION은 매 프레임 나왔다
        ids = [v[0] for v in video]
        assert len(ids) >= 22 and ids == sorted(ids)                     # 다른 HMI도 거의 모든 프레임을 받는다 (시작 직후는 접속 시점)
        by_id = {d.frame_id: d.capture_ts for d in dets}
        assert all(ts == by_id[fid] for fid, ts, _ in video)             # 영상과 DETECTION의 frame_id·capture_ts가 같다
        gaps = [b[2] - a[2] for a, b in zip(video, video[1:])]
        assert max(gaps) < 0.5                                           # 정상 클라이언트는 간격 ~100ms (부하 여유)
        assert server.dropped >= 20                                      # 멈춘 쪽은 송신 큐가 비지 않아 슬롯에서 계속 버린다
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


def _slow_hmi(port: int, rate_bps: int, stop: threading.Event, out: dict) -> None:
    """초당 rate_bps 바이트로 느리게 계속 읽고 ping에는 바로 pong하는 원시 소켓 HMI (브라우저와 같은 응답).

    수신 버퍼를 4 KiB로 줄여, HMI 쪽 커널 버퍼에 프레임이 쌓여 DET의 격리가 가려지지 않게 한다.
    out: frames(받은 프레임의 (frame_id, 받은 시각 - capture_ts ms)), pings, closed.
    """
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)
    s.connect(("127.0.0.1", port))
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall(HANDSHAKE.replace(b"dGhlIHNhbXBsZSBub25jZQ==", key.encode()))
    buf = b""
    while b"\r\n\r\n" not in buf:
        buf += s.recv(1)
    buf = buf.split(b"\r\n\r\n", 1)[1]

    def need(n: int) -> bytes:
        nonlocal buf
        while len(buf) < n:
            d = s.recv(min(4096, n - len(buf)))
            if not d:
                raise EOFError
            buf += d
            time.sleep(len(d) / rate_bps)
        chunk, buf = buf[:n], buf[n:]
        return chunk

    s.settimeout(1.0)
    try:
        while not stop.is_set():
            b0, b1 = need(2)
            length = b1 & 0x7F
            if length == 126:
                length = struct.unpack(">H", need(2))[0]
            elif length == 127:
                length = struct.unpack(">Q", need(8))[0]
            payload, opcode = need(length), b0 & 0x0F
            if opcode == 0x9:  # ping → 마스크한 pong
                out["pings"] += 1
                m = os.urandom(4)
                s.sendall(bytes([0x8A, 0x80 | len(payload)]) + m + bytes(c ^ m[i % 4] for i, c in enumerate(payload)))
            elif opcode == 0x2:
                fid, ts = struct.unpack_from(">IQ", payload)
                out["frames"].append((fid, time.time_ns() / 1e6 - ts))
            elif opcode == 0x8:
                out["closed"] = True
                return
    except (EOFError, OSError):
        if not stop.is_set():
            out["closed"] = True
    finally:
        s.close()


def test_REQ_AI_005_slow_reading_client_gets_latest_frames_and_stays_connected():
    """1차 리뷰 지적 1: 계속 읽지만 느린 HMI(20·30 KB/s, 프레임 약 5 KB × 10fps = 50 KB/s보다 느림).

    실제 판정 주기 2.0s로 6초 동안 프레임을 낸다(판정 2.0s에 ping, 4.0s에 pong을 받았는지 판정). 슬롯에서 버리므로 받은 프레임은 최신에 가깝고(늦음 1.0s 이하),
    ping이 쌓인 프레임 뒤로 밀리지 않아 끊기지 않는다.
    """
    async def body(server):
        stop = threading.Event()
        results = {rate: {"frames": [], "pings": 0, "closed": False} for rate in (20_000, 30_000)}
        threads = [threading.Thread(target=_slow_hmi, args=(server.port, rate, stop, out), daemon=True)
                   for rate, out in results.items()]
        for t in threads:
            t.start()
        await asyncio.sleep(0.3)
        frames = FrameSource(DEFAULT_FRAMES)
        for fid in range(60):
            server.publish(video_message(fid, time.time_ns() // 1_000_000, frames.next().jpeg))
            await asyncio.sleep(0.1)
        stop.set()
        for t in threads:
            t.join(2)
        return results

    results = asyncio.run(_with_server(body))
    for rate, out in results.items():
        ids = [fid for fid, _ in out["frames"]]
        assert not out["closed"], rate                                   # 끊기지 않았다
        assert out["pings"] >= 1, rate                                   # 2.0s 판정의 ping에 pong했고, 4.0s 판정에서 끊기지 않았다
        assert 10 <= len(ids) < 60 and ids == sorted(ids), (rate, ids)  # 일부만 받는다(버림), 순서는 그대로
        assert max(age for _, age in out["frames"]) <= 1000, (rate, out["frames"])  # 쌓인 옛 프레임이 아니다


def test_REQ_AI_005_stop_does_not_wait_for_handshaking_connection(capfd):
    """1차 리뷰 지적 4: 요청을 보내지 않는 TCP 연결이 있어도 stop()이 open_timeout(10s)을 기다리지 않는다."""
    async def body():
        server = VideoServer("127.0.0.1", 0)
        await server.start()
        idle = socket.create_connection(("127.0.0.1", server.port))
        await _settle()
        started = time.monotonic()
        await server.stop()
        idle.close()
        return time.monotonic() - started

    assert asyncio.run(body()) < 1.0
    assert "server shutdown" in capfd.readouterr().err  # 종료로 끊은 핸드셰이크 중 연결 (2차 리뷰 지적 3)
