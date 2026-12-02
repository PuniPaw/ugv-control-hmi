"""영상 프레임 원본: JPEG 크기 읽기와 파일 재생 (ICD 6.2·8.2)."""
import struct
from pathlib import Path

import pytest

from ugvc_det.app import DEFAULT_FRAMES
from ugvc_det.frames import FrameSource, jpeg_size


def _jpeg(w=64, h=48, sof=0xC0) -> bytes:
    """스텁 프레임 하나의 SOF 크기·종류만 바꾼 JPEG (Pillow 없이 만든다. 디코드는 하지 않는다)."""
    data = bytearray((DEFAULT_FRAMES / "000.jpg").read_bytes())
    i = data.index(b"\xff\xc0")
    data[i + 1] = sof
    data[i + 5:i + 9] = struct.pack(">HH", h, w)
    return bytes(data)


def _sof(marker: int, w: int, h: int) -> bytes:
    return b"\xff\xd8" + b"\xff" + bytes([marker]) + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"


def test_REQ_AI_004_jpeg_size_reads_baseline_sof():
    assert jpeg_size(_jpeg(64, 48)) == (64, 48)
    assert jpeg_size(_jpeg(641, 479)) == (641, 479)
    assert jpeg_size(_sof(0xC0, 4096, 1)) == (4096, 1)
    # SOF 앞에 다른 마커(APP0, 채움 바이트)가 있어도 건너뛴다
    app0 = b"\xff\xd8\xff\xe0" + struct.pack(">H", 6) + b"JFIF"
    assert jpeg_size(app0 + b"\xff\xff" + _sof(0xC0, 100, 50)[2:]) == (100, 50)


def test_REQ_AI_004_jpeg_size_rejects_invalid():
    bad = [
        b"", b"\xff", b"PNG not jpeg", _jpeg()[1:],
        b"\xff\xd8",                          # SOF 없이 끝
        b"\xff\xd8\xff\xd9",                  # EOI가 먼저
        b"\xff\xd8\xff\xda\x00\x02",          # SOS가 먼저
        _sof(0xC2, 64, 48),                   # progressive
        _sof(0xC1, 64, 48),                   # extended sequential
        _sof(0xC0, 0, 48), _sof(0xC0, 64, 0), _sof(0xC0, 4097, 48), _sof(0xC0, 64, 4097),
        _sof(0xC0, 64, 48)[:-8],              # SOF가 잘림
        b"\xff\xd8\xff\xe0\x00\x01",          # 마커 길이가 2 미만
        _jpeg(sof=0xC2),                      # progressive
    ]
    for data in bad:
        with pytest.raises(ValueError):
            jpeg_size(data)


def test_REQ_AI_004_frame_source_cycles_files(tmp_path: Path):
    for i, (w, h) in enumerate([(10, 20), (30, 40), (50, 60)]):
        (tmp_path / f"{i:03d}.jpg").write_bytes(_jpeg(w, h))
    (tmp_path / "notes.txt").write_text("무시")
    src = FrameSource(tmp_path)
    got = [(f.width, f.height) for f in (src.next() for _ in range(7))]
    assert got == [(10, 20), (30, 40), (50, 60), (10, 20), (30, 40), (50, 60), (10, 20)]  # 끝나면 처음으로
    with pytest.raises(ValueError, match="없다"):
        FrameSource(tmp_path / "missing")
    (tmp_path / "003.jpg").write_bytes(b"not a jpeg")
    with pytest.raises(ValueError, match="003.jpg"):
        FrameSource(tmp_path)
    (tmp_path / "003.jpg").write_bytes(_jpeg() + b"\x00" * (1 << 20))  # IF-04 메시지 1 MiB 초과
    with pytest.raises(ValueError, match="1 MiB"):
        FrameSource(tmp_path)


def test_REQ_AI_004_stub_frames_are_valid_640x480():
    src = FrameSource(DEFAULT_FRAMES)
    assert len(src) == 50  # 스텁 주기와 같다: 파일 번호 = frame_id % 50
    for _ in range(50):
        f = src.next()
        assert (f.width, f.height) == (640, 480) and f.jpeg[:2] == b"\xff\xd8" and f.jpeg[-2:] == b"\xff\xd9"
        assert 12 + len(f.jpeg) <= 1 << 20
