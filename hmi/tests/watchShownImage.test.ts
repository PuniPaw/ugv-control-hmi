// 영상 패널 다시 그리기 시점 (components/watchShownImage.ts, 실제 Vue watch). describe 없음.
import { expect, it } from "vitest";
import { nextTick, ref, shallowRef } from "vue";
import { watchShownImage } from "../src/components/watchShownImage";

it("REQ_AI_001 the video canvas redraws only when the shown image changes, not on every new view", async () => {
  const imgA = { id: "A" };
  const imgB = { id: "B" };
  const view = shallowRef<{ frame: { image: object } | null }>({ frame: null });
  const canvas = ref<object | null>(null);
  let draws = 0;
  const stop = watchShownImage(() => view.value.frame?.image, canvas, () => draws++);
  view.value = { frame: { image: imgA } }; // 첫 프레임: 캔버스가 아직 없음
  canvas.value = {}; // v-if로 캔버스가 생김
  await nextTick();
  expect(draws).toBe(1);
  for (let i = 0; i < 5; i++) {
    view.value = { frame: { image: imgA } }; // 같은 프레임으로 화면만 다시 판정 (새 View 객체)
    await nextTick();
  }
  expect(draws).toBe(1);
  view.value = { frame: { image: imgB } }; // 다음 프레임
  await nextTick();
  expect(draws).toBe(2);
  stop();
});
