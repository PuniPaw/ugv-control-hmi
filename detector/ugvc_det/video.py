"""IF-04 영상 송신: WebSocket 바이너리 서버 (ICD 8.1·8.2, SRS REQ-AI-005).

프레임 생성과 DETECTION 송신은 IF-04를 기다리지 않는다. `VideoServer.publish`는 await하지 않고 HMI마다 둔 슬롯에
넣기만 하며, 슬롯은 아직 보내지 못한 프레임을 가장 최근 1개만 가진다. 보내는 일은 HMI마다 따로 도는 태스크가 한다.

송신 태스크는 앞 프레임이 DET를 다 떠난 뒤(라이브러리 송신 버퍼와 커널 송신 큐가 모두 빈 뒤)에만 슬롯에서 다음
프레임을 꺼낸다. 그래서 DET 안에 머무는 프레임은 HMI마다 "보내는 중 1개 + 슬롯 1개"를 넘지 않고, 느린 HMI에는 쌓인
옛 프레임이 아니라 최신 프레임이 간다. ping도 보내는 중인 프레임 하나 뒤에만 밀린다 (PR #74 1차 리뷰 지적 1).
"""
from __future__ import annotations

import asyncio
import struct
import sys
from collections.abc import Awaitable, Callable
from http import HTTPStatus
from typing import Literal
from urllib.parse import urlsplit

from websockets.asyncio.server import Server, ServerConnection, serve
from websockets.exceptions import ConnectionClosed

from ugvc_det.frames import MESSAGE_HEADER_SIZE

try:  # 커널 송신 큐 길이(Linux SIOCOUTQ). 없는 플랫폼에서는 라이브러리 송신 버퍼만 본다
    import fcntl
    import termios
    _TIOCOUTQ: int | None = termios.TIOCOUTQ
except (ImportError, AttributeError):
    _TIOCOUTQ = None

VIDEO_PATH = "/video"
MAX_CLIENTS = 4
JUDGE_PERIOD_S = 2.0
DRAIN_POLL_S = 0.01  # 앞 프레임이 DET를 떠났는지 보는 간격

_PREFIX = struct.Struct(">IQ")  # frame_id u32 | capture_ts u64
assert _PREFIX.size == MESSAGE_HEADER_SIZE


def video_message(frame_id: int, capture_ts: int, jpeg: bytes) -> bytes:
    """IF-04 메시지 하나 = frame_id u32 | capture_ts u64 | JPEG (ICD 8.2)."""
    return _PREFIX.pack(frame_id, capture_ts) + jpeg


def unsent_bytes(conn: ServerConnection) -> int:
    """DET를 아직 떠나지 않은 바이트: 라이브러리(asyncio) 송신 버퍼 + 커널 송신 큐(HMI가 받았다고 응답하지 않은 것)."""
    transport = conn.transport
    n = transport.get_write_buffer_size()
    sock = transport.get_extra_info("socket")
    fd = sock.fileno() if sock is not None else -1
    if _TIOCOUTQ is not None and fd >= 0:  # 닫힌 소켓은 -1: 커널 큐가 없다 (2차 리뷰 지적 2)
        try:
            n += struct.unpack("i", fcntl.ioctl(fd, _TIOCOUTQ, b"\0\0\0\0"))[0]
        except (OSError, ValueError):
            pass
    return n


class LatestSlot:
    """아직 보내지 못한 프레임 자리. 새 프레임이 오면 대기 중이던 것을 바꾼다 (ICD 8.1 느린 HMI 격리)."""

    def __init__(self) -> None:
        self._msg: bytes | None = None
        self._ready = asyncio.Event()

    def put(self, msg: bytes) -> bool:
        """넣는다. 아직 보내지 못한 프레임을 버렸으면 True."""
        dropped = self._msg is not None
        self._msg = msg
        self._ready.set()
        return dropped

    async def take(self) -> bytes:
        """대기 프레임이 생길 때까지 기다렸다가 꺼낸다."""
        await self._ready.wait()
        msg, self._msg = self._msg, None
        self._ready.clear()
        assert msg is not None
        return msg


class PingJudge:
    """2초마다 판정한다 (ICD 8.1, GW IF-03과 같은 규칙). 입출력이 없는 순수 상태기계다.

    직전 판정 이후 받은 것이 있으면 ok, 없으면 ping을 보내고, ping을 보낸 뒤에도 받은 것이 없으면 close.
    """

    def __init__(self) -> None:
        self._received = False
        self._ping_pending = False

    def on_receive(self) -> None:
        """HMI에게서 무엇이든 받았다(메시지, pong)."""
        self._received = True

    def judge(self) -> Literal["ok", "ping", "close"]:
        if self._received:
            self._received = False
            self._ping_pending = False
            return "ok"
        if self._ping_pending:
            return "close"
        self._ping_pending = True
        return "ping"


def _log(line: str) -> None:
    print(f"IF-04 {line}", file=sys.stderr, flush=True)


class VideoServer:
    """`ws://<host>:<port>/video`. 동시 접속은 `MAX_CLIENTS`개까지, 넘으면 HTTP 503."""

    def __init__(self, host: str = "127.0.0.1", port: int = 8081, *, max_clients: int = MAX_CLIENTS,
                 judge_period_s: float = JUDGE_PERIOD_S,
                 sleep: Callable[[float], Awaitable[None]] = asyncio.sleep):
        self._host = host
        self._max = max_clients
        self._judge_period_s = judge_period_s
        self._sleep = sleep
        self._slots: set[LatestSlot] = set()
        self._server: Server | None = None
        self._open: set[ServerConnection] = set()  # 수락한 TCP 연결 전부 (핸드셰이크 중 포함)
        self.port = port
        self._stopping = False
        self.dropped = 0  # 느린 HMI 때문에 버린 프레임 수 (진단용)

    async def start(self) -> None:
        open_conns, max_clients, video = self._open, self._max, self

        class _Connection(ServerConnection):
            """TCP 연결이 받아들여진 때부터 센다. 핸드셰이크 중인 연결도 자리를 차지한다 (ICD 8.1).

            자리가 없을 때 들어온 연결(`over_limit`)은 세지 않고 요청이 오면 503으로 답한다.
            `_handle`에 들어가지 못하고 닫힌 연결(거절, 핸드셰이크 미완료)도 여기서 사유를 한 줄 남긴다.
            """
            over_limit = False
            logged = False  # 끊김 사유를 이미 남겼다 (거절 응답 또는 `_handle`)

            def connection_made(self, transport):
                super().connection_made(transport)
                self.over_limit = sum(not c.over_limit for c in open_conns) >= max_clients
                open_conns.add(self)

            def connection_lost(self, exc):
                open_conns.discard(self)
                if not self.logged:
                    why = "server shutdown" if video._stopping else "handshake not completed"
                    _log(f"disconnect {transport_peer(self)}: {why}")
                super().connection_lost(exc)

        def process_request(conn: _Connection, request):
            path = urlsplit(request.path).path
            if path != VIDEO_PATH:
                conn.logged = True
                _log(f"disconnect {transport_peer(conn)}: rejected 404 ({path})")
                return conn.respond(HTTPStatus.NOT_FOUND, "not found\n")
            if conn.over_limit:
                conn.logged = True
                _log(f"disconnect {transport_peer(conn)}: rejected 503 (over {max_clients} connections)")
                return conn.respond(HTTPStatus.SERVICE_UNAVAILABLE, "too many connections\n")
            return None

        self._server = await serve(
            self._handle, self._host, self.port, process_request=process_request, create_connection=_Connection,
            ping_interval=None, compression=None)  # 기본 keepalive는 끄고 PingJudge로 판정한다. JPEG는 압축되지 않는다
        self.port = self._server.sockets[0].getsockname()[1]

    async def stop(self) -> None:
        """남은 연결을 모두 바로 끊고 닫는다. 핸드셰이크 중인 연결의 open_timeout을 기다리지 않는다 (1차 리뷰 지적 4)."""
        self._stopping = True
        if self._server is not None:
            self._server.close(close_connections=False)
            for _ in range(2):  # 닫기 직전에 수락돼 connection_made가 아직 안 불린 연결도 한 바퀴 뒤에 끊는다
                for conn in list(self._open):
                    conn.transport.abort()
                await asyncio.sleep(0)
            await self._server.wait_closed()

    def publish(self, msg: bytes) -> None:
        """접속한 모든 HMI의 슬롯에 넣는다. 기다리지 않는다."""
        for slot in self._slots:
            if slot.put(msg):
                self.dropped += 1

    async def _handle(self, conn: ServerConnection) -> None:
        conn.logged = True  # 사유는 아래 finally가 남긴다
        slot, judge = LatestSlot(), PingJudge()
        reason: list[str] = []  # 처음 정해진 끊김 사유
        peer = conn.remote_address

        def fail(why: str) -> None:
            if not reason:
                reason.append(why)

        async def sender() -> None:
            try:
                while True:
                    await conn.send(await slot.take())
                    while unsent_bytes(conn) > 0:  # 앞 프레임이 DET를 다 떠난 뒤에만 다음 프레임을 꺼낸다
                        await self._sleep(DRAIN_POLL_S)
            except ConnectionClosed:
                pass  # 끊김은 수신 루프가 사유와 함께 기록한다
            except Exception as e:  # noqa: BLE001 - 전송 오류는 이 연결만 닫는다
                fail(f"send error: {e!r}")
                conn.transport.abort()

        async def ping_and_wait() -> None:
            try:
                pong = await conn.ping()
                await pong
                judge.on_receive()
            except ConnectionClosed:
                pass

        async def judge_loop() -> None:
            pings: set[asyncio.Task] = set()
            try:
                while True:
                    await self._sleep(self._judge_period_s)
                    verdict = judge.judge()
                    if verdict == "ping":
                        t = asyncio.create_task(ping_and_wait())  # 쓰기가 막혀도 판정이 멈추지 않게 따로 돈다
                        pings.add(t)
                        t.add_done_callback(pings.discard)
                    elif verdict == "close":
                        fail("ping timeout")
                        conn.transport.abort()  # close 프레임 없이 끊는다 (GW와 같다)
                        return
            finally:
                for t in pings:
                    t.cancel()

        self._slots.add(slot)
        tasks = [asyncio.create_task(sender()), asyncio.create_task(judge_loop())]
        try:
            async for _ in conn:  # HMI가 보낸 메시지는 무시하되 받은 것으로 센다
                judge.on_receive()
        except ConnectionClosed:
            pass
        finally:
            fail("server shutdown" if self._stopping else _close_reason(conn))  # 이미 정해진 사유가 있으면 그대로
            self._slots.discard(slot)
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            _log(f"disconnect {peer}: {reason[0]}")


def transport_peer(conn: ServerConnection) -> object:
    return conn.transport.get_extra_info("peername") if conn.transport is not None else None


def _close_reason(conn: ServerConnection) -> str:
    """닫힌 연결의 사유. 누가 먼저 close 프레임을 보냈는지와 close code를 적는다."""
    p = conn.protocol
    if p.close_rcvd is not None and p.close_rcvd_then_sent is not False:
        return f"closed by HMI (code {p.close_rcvd.code})"
    if p.close_sent is not None:
        return f"closed by DET (code {p.close_sent.code})"  # 예: 1009 message too big, 프로토콜 오류
    return "connection lost"
