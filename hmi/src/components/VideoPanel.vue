<script setup lang="ts">
// 영상 패널 (REQ-AI-001·002, REQ-HMI-008). 어떤 프레임을 어떤 박스와 낼지, 영상 상태 문구는 state/video.ts가 정하고
// 여기서는 그리기만 한다. 캔버스의 픽셀 크기는 그 JPEG 크기이고 CSS로 패널 폭에 맞춰 같은 비율로 줄인다(레터박스 없음).
// 박스는 img_w·img_h에 대한 비율(BoxView)에 캔버스 크기를 곱해 그리므로 표시 크기에 비례한다 (ICD 8.3 박스 좌표).
import { ref, watch } from "vue";
import type { VideoView } from "../state/video";

const props = defineProps<{ view: VideoView<ImageBitmap> }>();
const canvas = ref<HTMLCanvasElement | null>(null);

function draw() {
  const c = canvas.value;
  const f = props.view.frame;
  if (!c || !f) return;
  c.width = f.image.width;
  c.height = f.image.height;
  const g = c.getContext("2d");
  if (!g) return;
  g.drawImage(f.image, 0, 0);
  g.lineWidth = Math.max(2, c.width / 320);
  g.font = `${Math.max(12, Math.round(c.width / 40))}px system-ui, sans-serif`;
  g.textBaseline = "bottom";
  for (const b of f.boxes) {
    const [x, y, w, h] = [b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height];
    g.strokeStyle = "#ffd400";
    g.strokeRect(x, y, w, h);
    g.fillStyle = "#ffd400";
    g.fillText(`${b.cls} ${(b.conf * 100).toFixed(0)}%`, x + 2, Math.max(y - 2, 14));
  }
}

// 표시한 프레임이 바뀔 때만 그린다: 화면 판정(IF-03 메시지, tick)마다 view.frame 객체는 새로 만들어지지만 프레임마다
// 이미지가 다르므로 이미지 정체성으로 본다(박스는 그 프레임을 표시할 때 정해져 바뀌지 않는다). 캔버스가 생긴 직후에도 그린다
watch(() => [props.view.frame?.image, canvas.value], draw, { flush: "post" });
</script>

<template>
  <section
    class="video"
    data-testid="video-panel"
    :data-status="view.status"
    :data-stale="view.stale"
    :data-frame-id="view.frame?.frameId ?? ''"
    :data-box-count="view.frame ? view.frame.boxes.length : ''"
    :data-with-result="view.frame ? view.frame.withResult : ''"
  >
    <div class="head">
      <h2>영상</h2>
      <span class="status" :class="view.status" data-testid="video-status">{{ view.text }}</span>
    </div>
    <canvas v-if="view.frame" ref="canvas" :class="{ dim: view.stale }" />
    <p v-else class="empty">표시한 프레임 없음</p>
    <p v-if="view.discarded > 0" class="sub" data-testid="video-discarded">형식 오류로 폐기한 영상 메시지 {{ view.discarded }}개</p>
  </section>
</template>

<style scoped>
.video { background: var(--panel); border: 1px solid var(--line); border-radius: 4px; padding: 6px 10px 10px; }
.head { display: flex; align-items: baseline; justify-content: space-between; }
h2 { font-size: 13px; color: var(--muted); margin: 4px 0 8px; letter-spacing: 0.05em; }
.status { font-size: 12px; }
.status.OK { color: var(--ok); }
.status.CONNECTING, .status.NO_VIDEO { color: var(--warn); }
.status.DISCONNECTED { color: var(--bad); }
canvas { display: block; width: 100%; height: auto; background: #000; }
.dim { opacity: 0.45; }
.empty { aspect-ratio: 4 / 3; margin: 0; display: grid; place-items: center; background: #0b0f13; color: var(--muted); font-size: 12px; }
.sub { color: var(--muted); font-size: 12px; margin: 6px 0 0; }
</style>
