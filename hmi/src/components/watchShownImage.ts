// 영상 패널의 다시 그리기 시점 (VideoPanel.vue). 화면 판정(IF-03 메시지, 250ms tick)마다 VideoView.frame 객체는 새로
// 만들어지지만, 표시한 프레임마다 이미지가 다르고 박스는 그 프레임을 표시할 때 정해지므로 이미지 정체성과 캔버스만 본다.
// 다중 소스 형태로 둔다: getter 하나가 배열을 돌려주면 매번 새 배열이라 Vue가 바뀐 것으로 보고 매번 그린다(PR #75 2차 리뷰).
import { watch, type Ref, type WatchStopHandle } from "vue";

export function watchShownImage<I, C>(image: () => I | undefined, canvas: Ref<C | null>, draw: () => void): WatchStopHandle {
  return watch([image, canvas], draw, { flush: "post" });
}
