#!/usr/bin/env python3
"""DET 스텁 탐지기용 영상 프레임 50장을 만든다 (개발용, Pillow 필요. DET 실행에는 필요 없다).

testdata/video/stub/000.jpg ~ 049.jpg: 640x480 baseline JPEG. k번째 파일은 스텁 패턴의 k번째 프레임
(`ugvc_det.stub.pattern(k)`)에 있는 객체를 단순한 도형으로 그린다. 그래서 HMI가 그리는 박스가 도형 위에 놓인다.
DET는 파일을 이름순으로 재생하고 끝나면 처음으로 돌아가므로, 파일 번호 = frame_id % 50이다.

사용: python3 tools/gen_det_frames.py [출력 디렉터리]
      python3 tools/gen_det_frames.py --noise <출력 디렉터리>
스텁 패턴(detector/ugvc_det/stub.py)을 바꾸면 다시 만들어 커밋한다.

--noise: 카메라 영상처럼 큰 프레임(장당 수십 KiB)을 만든다. 같은 그림에 고정 시드의 잡음을 섞고 품질 85로 저장한다.
지연 실측(hmi/e2e/latency.mjs --frames)에서 프레임 크기의 영향을 볼 때 쓰고, 커밋하지 않는다(기본 영상은 잡음 없음).
커밋된 스텁 영상을 덮어쓰지 않도록 출력 디렉터리를 반드시 받고, 기본 영상 디렉터리는 거절한다.
"""
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "python"), str(ROOT / "detector")]

from ugvc_det.detector import CONFIDENCE_THRESHOLD_LSB, confidence_lsb  # noqa: E402
from ugvc_det.stub import PERIOD, pattern  # noqa: E402
from ugvc_proto.detection import ClassId  # noqa: E402

W, H = 640, 480
BACKGROUND = (38, 44, 52)
GROUND = (52, 60, 56)
COLORS = {
    ClassId.PERSON: (232, 168, 64),
    ClassId.VEHICLE: (72, 140, 220),
    ClassId.ARMORED_VEHICLE: (96, 168, 96),
}
UNLISTED_COLOR = (176, 112, 200)
DIM = 0.45  # 임계값 미만(보내지 않는) 객체는 어둡게 그린다


def _dim(color: tuple[int, int, int]) -> tuple[int, int, int]:
    return tuple(int(c * DIM + BACKGROUND[i] * (1 - DIM)) for i, c in enumerate(color))


def _draw_object(d: ImageDraw.ImageDraw, o, x: int, y: int, w: int, h: int) -> None:
    color = COLORS.get(o.class_id, UNLISTED_COLOR)
    if confidence_lsb(o.confidence) < CONFIDENCE_THRESHOLD_LSB:  # DET와 같은 반올림
        color = _dim(color)
    box = (x, y, x + w, y + h)
    if o.class_id == ClassId.PERSON:
        head = min(w, h // 4)
        d.ellipse((x + (w - head) // 2, y, x + (w + head) // 2, y + head), fill=color)
        d.rectangle((x + w // 6, y + head + 2, x + w - w // 6, y + h), fill=color)
    elif o.class_id == ClassId.VEHICLE:
        d.rectangle((x, y + h // 3, x + w, y + h - h // 6), fill=color)
        d.rectangle((x + w // 5, y, x + w - w // 5, y + h // 3), fill=color)
        for cx in (x + w // 4, x + w - w // 4):
            d.ellipse((cx - h // 8, y + h - h // 4, cx + h // 8, y + h), fill=(20, 22, 26))
    elif o.class_id == ClassId.ARMORED_VEHICLE:
        d.rectangle((x, y + h // 4, x + w, y + h), fill=color)
        d.rectangle((x + w // 3, y, x + w - w // 4, y + h // 4), fill=color)
        d.line((x + w - w // 4, y + h // 8, x + w + w // 6, y + h // 8), fill=color, width=6)
    else:
        d.ellipse(box, fill=color)


def render(k: int, font) -> Image.Image:
    img = Image.new("RGB", (W, H), BACKGROUND)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 250, W, H), fill=GROUND)
    for o in pattern(k):
        _draw_object(d, o, round(o.x), round(o.y), round(o.w), round(o.h))
    d.text((8, 6), f"UGVC DET stub  frame {k:02d}", fill=(220, 220, 220), font=font)
    return img


# 잡음 비율: 화소 = (1 - a) × 그림 + a × 잡음(0~255 균일). 그림 쪽 화소가 잡음 평균(127.5) 쪽으로 a만큼 끌린다
NOISE_BLEND = 40 / 255


def add_noise(img: Image.Image, seed: int) -> Image.Image:
    """고정 시드의 균일 잡음을 NOISE_BLEND 비율로 섞는다. 같은 seed면 같은 그림이 나온다."""
    rng = random.Random(seed)
    noise = Image.frombytes("RGB", img.size, rng.randbytes(img.size[0] * img.size[1] * 3))
    return Image.blend(img, noise, NOISE_BLEND)


def main() -> None:
    args = sys.argv[1:]
    noise = "--noise" in args
    args = [a for a in args if a != "--noise"]
    stub_dir = ROOT / "testdata" / "video" / "stub"
    if noise and (not args or Path(args[0]).resolve() == stub_dir.resolve()):
        sys.exit("--noise에는 커밋된 스텁 영상(testdata/video/stub)이 아닌 출력 디렉터리를 주어야 한다")
    out = Path(args[0]) if args else stub_dir
    out.mkdir(parents=True, exist_ok=True)
    font = ImageFont.load_default(size=16)
    total = 0
    for k in range(PERIOD):
        path = out / f"{k:03d}.jpg"
        img = render(k, font)
        if noise:
            add_noise(img, k).save(path, "JPEG", quality=85, subsampling=2, optimize=True, progressive=False)
        else:
            img.save(path, "JPEG", quality=60, subsampling=2, optimize=True, progressive=False)
        total += path.stat().st_size
    print(f"{PERIOD} frames, {total / 1024:.1f} KiB total -> {out}")


if __name__ == "__main__":
    main()
