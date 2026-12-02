<script setup lang="ts">
// HMI 최상위: HmiController(연결 + 상태 + 주기 판정 + 화면 판정)를 만들고 view()를 그리기만 한다.
// 실제 시계(Date.now, performance.now), WebSocket, JPEG 디코드(createImageBitmap)는 이 파일에서 주입한다.
import { computed, onBeforeUnmount, onMounted, shallowRef } from "vue";
import { HmiController, randomReqId, type View } from "./app/hmiController";
import { browserSocket, defaultGwUrl, defaultVideoUrl } from "./net/wsConnection";
import AlertList from "./components/AlertList.vue";
import CommandPanel from "./components/CommandPanel.vue";
import ConnectionBanner from "./components/ConnectionBanner.vue";
import MapView from "./components/MapView.vue";
import StatusPanel from "./components/StatusPanel.vue";
import VideoPanel from "./components/VideoPanel.vue";

const gwUrl = defaultGwUrl(window.location.hostname, import.meta.env.VITE_GW_URL);
const videoUrl = defaultVideoUrl(window.location.hostname, import.meta.env.VITE_VIDEO_URL);

const controller = new HmiController<ImageBitmap>(
  gwUrl,
  {
    now: () => Date.now(),
    monotonic: () => performance.now(),
    newReqId: randomReqId,
    openSocket: browserSocket,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
    video: {
      url: videoUrl,
      // 디코드가 끝나야 "받은" 프레임이다 (ICD 8.2). 실패하면 reject → 폐기 계수
      decode: (jpeg) => createImageBitmap(new Blob([jpeg], { type: "image/jpeg" })),
      release: (img) => img.close(),
    },
  },
  (v) => (view.value = v),
  (msg) => console.warn(msg),
);

// 매번 새 객체 → 깊은 반응성 대신 shallowRef로 통째 교체
const view = shallowRef<View<ImageBitmap>>(controller.view());
const state = computed(() => view.value.state);
// 등급별 자리 (REQ-HMI-003): WARNING·CAUTION은 배너 바로 아래 전체 폭(WARNING이 위), ADVISORY는 오른쪽 패널 위
const urgent = computed(() => view.value.alerts.filter((a) => a.level !== "ADVISORY"));
const advisory = computed(() => view.value.alerts.filter((a) => a.level === "ADVISORY"));
const ack = (id: number) => controller.acknowledgeAlert(id);

let clock = 0;
let videoClock = 0;
onMounted(() => {
  controller.start();
  clock = window.setInterval(() => controller.tick(), 250); // tick이 판정 후 view를 갱신한다
  videoClock = window.setInterval(() => controller.videoTick(), 50); // 영상 보류 기한 (ICD 8.3: 50ms 이하 간격)
});
onBeforeUnmount(() => {
  controller.stop();
  window.clearInterval(clock);
  window.clearInterval(videoClock);
});
</script>

<template>
  <div class="layout">
    <ConnectionBanner class="banner" :level="view.banner.level" :text="view.banner.text" :gw-url="gwUrl" />
    <AlertList class="alerts" data-testid="alerts-urgent" :rows="urgent" @ack="ack" />
    <div class="main">
      <MapView class="map" :fix="state.fix" :fix-valid="view.fixValid" :track="state.track" :stale="view.stale.vehicle" :route="view.route" />
      <!-- 영상은 지도 위 오른쪽 위에 겹쳐 둔다: 오른쪽 패널(경고·상태·명령)의 자리를 줄이지 않는다 -->
      <VideoPanel class="video" :view="view.video" />
    </div>
    <div class="side">
      <AlertList data-testid="alerts-advisory" :rows="advisory" @ack="ack" />
      <StatusPanel class="status" :view="view" :latency="view.latency" />
      <CommandPanel
        :view="view.command"
        @request="(spec) => controller.requestCommand(spec)"
        @cancel="controller.cancelCommand()"
        @confirm="controller.confirmCommand()"
      />
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template: "banner banner" auto "alerts alerts" auto "main panel" 1fr / 1fr 320px;
  height: 100%;
}
.banner { grid-area: banner; }
.alerts { grid-area: alerts; max-height: 30vh; overflow-y: auto; }
.main { grid-area: main; position: relative; display: grid; min-height: 0; }
/* Leaflet 컨트롤(z 1000) 위 */
.video { position: absolute; top: 10px; right: 10px; width: min(45%, 400px); z-index: 1100; box-shadow: 0 2px 8px #0008; }
.side { grid-area: panel; display: flex; flex-direction: column; min-height: 0; }
.status { flex: 1; min-height: 0; }
@media (max-width: 800px) {
  .layout { grid-template: "banner" auto "alerts" auto "main" 55vh "panel" auto / 1fr; height: auto; min-height: 100%; }
}
</style>
