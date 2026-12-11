import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Rect } from '../../model/motion';
import { openingCamera, resizedCamera, ViewMemory, viewToKeep } from '../../model/view';
import type { useCanvasMotion, ViewportPolicy } from './useCanvasMotion';

/** 카메라가 이만큼 멈춰 있으면 보던 화면을 저장한다(ms). */
const REMEMBER_DELAY = 300;

type Shown = { scope: string | null; cards: Rect[] };
type Motion = Pick<ReturnType<typeof useCanvasMotion>, 'camera' | 'animateTo' | 'measured' | 'motionTarget' | 'startCoast'>;

/** 지금 범위의 카드와 기억으로 시작·크기 변경 카메라를 정한다. */
export function useViewPolicy({ scope, cards }: Shown, noteIds: () => Iterable<string>): { memory: ViewMemory; policy: ViewportPolicy } {
  const [memory] = useState(() => new ViewMemory(() => window.localStorage));
  const forgetDeleted = useEffectEvent(() => memory.keepOnly(noteIds()));
  useEffect(() => forgetDeleted(), []);
  return { memory, policy: {
    opened: (size) => openingCamera(cards, size, memory.get(scope)),
    resized: (camera, from, to) => resizedCamera(camera, cards, from, to),
  } };
}

/** 범위마다 보던 화면을 남기고, 범위를 옮기면 그 화면으로 잇는다. */
export function useRememberedView({ scope, cards }: Shown, motion: Motion, memory: ViewMemory, policy: ViewportPolicy) {
  // 지금 카메라가 비추는 범위와 카드. 범위가 바뀐 순간에는 떠나는 쪽을 가리킨다.
  const shown = useRef<Shown>({ scope, cards });
  const remember = useEffectEvent(() => {
    const size = motion.measured();
    if (!size || !shown.current.cards.length) return;
    const view = viewToKeep(motion.motionTarget(), shown.current.cards, size);
    if (view) memory.put(shown.current.scope, view);
    else memory.forget(shown.current.scope);
  });
  const switchScope = useEffectEvent(() => {
    remember();
    motion.startCoast([0, 0]);
    const size = motion.measured(); const next = size && policy.opened(size);
    if (next) motion.animateTo(next);
  });
  useLayoutEffect(() => {
    if (shown.current.scope !== scope) switchScope();
    shown.current = { scope, cards };
  }, [scope, cards]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 카메라가 움직일 때마다 저장을 다시 미룬다.
  useEffect(() => {
    const timer = setTimeout(remember, REMEMBER_DELAY);
    return () => clearTimeout(timer);
  }, [motion.camera]);
  // 움직이는 도중 창을 닫거나 화면을 떠나도 도착할 위치를 남긴다.
  useLayoutEffect(() => {
    const leave = () => remember();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
}
