"""영상 프레임 원본: JPEG 파일 재생 (ICD 6.2 "영상 파일을 재생할 때", 8.2).

img_w·img_h는 항상 JPEG 자체에서 읽는다. 파일 이름이나 설정으로 정하지 않는다 (ICD 6.2).
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

MAX_DIMENSION = 4096          # DETECTION img_w·img_h 범위 (ICD 6.2)
MAX_MESSAGE_SIZE = 1 << 20    # IF-04 메시지 상한 1 MiB (ICD 8.2)
MESSAGE_HEADER_SIZE = 12      # IF-04 메시지 머리: frame_id u32 + capture_ts u64 (ICD 8.2, video.py가 씀)

_SOF_BASELINE = 0xC0
# C4 DHT, C8 JPG, CC DAC는 SOF가 아니다. 나머지 C1~CF는 baseline이 아닌 SOF (확장·progressive·무손실·산술 부호화)
_NOT_SOF = {0xC4, 0xC8, 0xCC}


@dataclass(frozen=True)
class JpegFrame:
    jpeg: bytes
    width: int
    height: int


def jpeg_size(data: bytes) -> tuple[int, int]:
    """baseline JPEG의 (너비, 높이). SOI부터 마커를 따라가 SOF0에서 읽는다. 읽을 수 없으면 ValueError."""
    if data[:2] != b"\xff\xd8":
        raise ValueError("JPEG 시작 표식(SOI)이 아니다")
    i, n = 2, len(data)
    while True:
        while i < n and data[i] != 0xFF:  # 마커 사이의 쓰레기는 건너뛴다
            i += 1
        while i < n and data[i] == 0xFF:  # 채움 바이트
            i += 1
        if i >= n:
            raise ValueError("SOF를 찾기 전에 데이터가 끝났다")
        marker = data[i]
        i += 1
        if marker in (0x00, 0x01) or 0xD0 <= marker <= 0xD8:  # 길이 없는 마커 (스터핑, TEM, RSTn, SOI)
            continue
        if marker in (0xD9, 0xDA):  # EOI, SOS: SOF 없이 이미지 데이터가 시작됐다
            raise ValueError("SOF 없이 이미지 데이터가 시작됐다")
        if i + 2 > n:
            raise ValueError("마커 길이가 잘렸다")
        seg_len = int.from_bytes(data[i:i + 2], "big")
        if 0xC0 <= marker <= 0xCF and marker not in _NOT_SOF:
            if marker != _SOF_BASELINE:
                raise ValueError(f"baseline이 아닌 JPEG(SOF 0x{marker:02X})")
            if seg_len < 8 or i + 7 > n:
                raise ValueError("SOF0가 잘렸다")
            height = int.from_bytes(data[i + 3:i + 5], "big")
            width = int.from_bytes(data[i + 5:i + 7], "big")
            if not (1 <= width <= MAX_DIMENSION and 1 <= height <= MAX_DIMENSION):
                raise ValueError(f"크기 {width}x{height}가 1~{MAX_DIMENSION} 밖이다")
            return width, height
        if seg_len < 2:
            raise ValueError("마커 길이가 잘못됐다")
        i += seg_len


class FrameSource:
    """디렉터리의 *.jpg를 이름순으로 모두 읽어 두고 `next()`마다 하나씩 돌려준다. 끝에 닿으면 처음으로 돌아간다.

    시작할 때 모든 파일을 검증한다(없음, 잘못된 JPEG, IF-04 상한 초과는 실행 전에 알린다).
    """

    def __init__(self, directory: Path | str):
        paths = sorted(Path(directory).glob("*.jpg"))
        if not paths:
            raise ValueError(f"{directory}에 *.jpg 프레임이 없다")
        self._frames: list[JpegFrame] = []
        for p in paths:
            data = p.read_bytes()
            try:
                w, h = jpeg_size(data)
            except ValueError as e:
                raise ValueError(f"{p}: {e}") from e
            if MESSAGE_HEADER_SIZE + len(data) > MAX_MESSAGE_SIZE:
                raise ValueError(f"{p}: IF-04 메시지가 1 MiB를 넘는다 ({MESSAGE_HEADER_SIZE + len(data)}B)")
            self._frames.append(JpegFrame(data, w, h))
        self._next = 0

    def __len__(self) -> int:
        return len(self._frames)

    def next(self) -> JpegFrame:
        frame = self._frames[self._next]
        self._next = (self._next + 1) % len(self._frames)
        return frame
