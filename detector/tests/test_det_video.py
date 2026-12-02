"""IF-04 메시지 형식과 순수 부품 (ICD 8.1·8.2)."""
import asyncio
import struct

from ugvc_det.video import LatestSlot, PingJudge, video_message


def test_REQ_AI_005_video_message_format():
    jpeg = b"\xff\xd8abc\xff\xd9"
    msg = video_message(0xFFFFFFFF, 0x0102030405060708, jpeg)
    assert msg[:12].hex() == "ffffffff0102030405060708"  # frame_id u32 BE | capture_ts u64 BE
    assert msg[12:] == jpeg and len(msg) == 12 + len(jpeg)
    assert struct.unpack(">IQ", msg[:12]) == (0xFFFFFFFF, 0x0102030405060708)


def test_REQ_AI_005_latest_slot_keeps_only_newest():
    async def go():
        slot = LatestSlot()
        assert slot.put(b"a") is False          # 비어 있었다
        assert slot.put(b"b") is True           # 보내지 못한 a를 버렸다
        assert slot.put(b"c") is True
        assert await slot.take() == b"c"        # 가장 최근 1개만 남는다
        waiting = asyncio.ensure_future(slot.take())
        await asyncio.sleep(0)
        assert not waiting.done()               # 꺼낸 뒤에는 새 프레임이 올 때까지 기다린다
        assert slot.put(b"d") is False
        assert await asyncio.wait_for(waiting, 1) == b"d"
    asyncio.run(go())


def test_REQ_AI_005_ping_judge_pings_then_closes_without_reply():
    j = PingJudge()
    assert j.judge() == "ping"    # 직전 2초 동안 받은 것이 없다
    assert j.judge() == "close"   # ping 뒤 다음 판정까지도 없다
    assert j.judge() == "close"


def test_REQ_AI_005_ping_judge_keeps_responsive_client():
    j = PingJudge()
    j.on_receive()
    assert j.judge() == "ok"                 # 받은 것이 있으면 ping도 필요 없다
    assert j.judge() == "ping"
    j.on_receive()                           # pong(또는 아무 메시지)
    assert j.judge() == "ok"
    assert j.judge() == "ping"               # ping 대기 표시가 지워져서 새로 ping부터 시작한다
    j.on_receive()
    assert j.judge() == "ok"
