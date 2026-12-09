/**
 * 연속 입력(터치패드) 다듬기: 프레임 합치기 → 속도 곡선. 모든 연산은 이벤트·프레임당 O(1), 상태는 누적값 하나다.
 * 튐을 누르는 곳은 프레임 단위 곡선 한 곳뿐이다(이벤트별 상한을 두지 않는다).
 */
import type { WheelIntent } from './wheel';

/** 한 프레임에 반영하는 확대 속도 상한(ln 배율, 약 6%). 손가락 속도는 따르되 관성 튐은 누른다. */
export const MAX_ZOOM_LOG_PER_FRAME = 0.06;
/** 한 프레임에 반영하는 이동 상한(화면 px). */
export const MAX_PAN_PER_FRAME = 80;
/** 속도 곡선 문턱(px/프레임): 이 아래는 선형. OS 가속은 빠른 손놀림에서만 커진다. */
const PAN_KNEE = 12;
/** 문턱을 넘는 속도에 곱하는 비율. OS 가속으로 부풀려진 몫을 덜어 낸다. */
const PAN_OVER_KNEE_RATIO = 0.2;
/** 이동 전체 배율. 손가락보다 약간 느리게 움직여 세밀한 위치 맞춤을 돕는다. */
export const PAN_GAIN = 0.75;

const clampAbs = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * 이동 속도 곡선(soft knee): 느린 이동은 PAN_GAIN 배율 그대로, 빠른 이동은 문턱을 넘는 몫만 줄인다.
 * 벡터 크기에 적용해 방향을 지키고, 상한 전까지 단조 증가라 더 빨리 움직이면 항상 더 간다.
 */
export function panCurve([x, y]: [number, number]): [number, number] {
  const speed = Math.hypot(x, y);
  if (speed === 0) return [0, 0];
  const curved = speed <= PAN_KNEE ? speed : PAN_KNEE + (speed - PAN_KNEE) * PAN_OVER_KNEE_RATIO;
  const scale = Math.min(curved * PAN_GAIN, MAX_PAN_PER_FRAME) / speed;
  return [x * scale, y * scale];
}

export type TouchpadFrameOutput = { zoom?: { factor: number; point: [number, number] }; pan?: [number, number] };

/**
 * 프레임 합치기: 터치패드는 한 화면 프레임에 이벤트를 고르지 않은 간격으로 여러 개 보낸다.
 * 프레임마다 한 번만 반영해 떨림을 없앤다. 확대는 로그 공간에서 더해 곱과 같고, 기준점은 가장 최근 포인터다.
 */
export function createTouchpadFrame() {
  let zoomLog = 0;
  let point: [number, number] | undefined;
  let pan: [number, number] | undefined;
  return {
    add(intent: WheelIntent, at: [number, number]) {
      if (intent.kind === 'zoom') { zoomLog += Math.log(intent.factor); point = at; }
      else pan = [(pan?.[0] ?? 0) + intent.delta[0], (pan?.[1] ?? 0) + intent.delta[1]];
    },
    take(): TouchpadFrameOutput {
      const out: TouchpadFrameOutput = {};
      if (point) out.zoom = { factor: Math.exp(clampAbs(zoomLog, MAX_ZOOM_LOG_PER_FRAME)), point };
      if (pan) out.pan = panCurve(pan);
      zoomLog = 0; point = undefined; pan = undefined;
      return out;
    },
  };
}
