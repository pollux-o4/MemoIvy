import { type RefObject, useEffect, useRef } from 'react';
import type { CameraFeel } from '../../model/motion';
import { createTouchpadFrame } from '../../model/touchpad';
import { type WheelSourceKind, wheelIntent } from '../../model/wheel';

/** 입력 종류 → 카메라 반응(SSoT): 휠 칸은 미끄러지듯, 손가락 직접 조작은 지연 없이 따른다. */
const FEEL: Record<WheelSourceKind, CameraFeel> = { notch: 'glide', continuous: 'follow' };

type Camera = { panBy: (delta: [number, number], feel: CameraFeel) => void; zoomAtScreen: (point: [number, number], factor: number) => void };

/** React onWheel은 passive라 Ctrl+휠의 페이지 확대·스크롤을 막지 못해 직접 등록한다. */
export function useCanvasWheel(host: RefObject<HTMLDivElement | null>, camera: Camera) {
  const latest = useRef(camera);
  latest.current = camera;
  useEffect(() => {
    const board = host.current;
    if (!board) return;
    // 휠 칸은 바로, 연속 입력은 프레임마다 합쳐 보낸다. 움직임은 둘 다 카메라 스프링이 맡는다.
    const frame = createTouchpadFrame();
    let scheduled = 0;
    const flush = () => {
      scheduled = 0;
      const { zoom, pan } = frame.take();
      if (zoom) latest.current.zoomAtScreen(zoom.point, zoom.factor);
      if (pan) latest.current.panBy(pan, FEEL.continuous);
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.target instanceof Element) {
        const preview = event.target.closest<HTMLElement>('.canvas-checklist-preview.is-expanded');
        // 본문 스크롤과 카메라 이동을 같은 휠 제스처에서 섞지 않는다.
        if (preview && preview.scrollHeight > preview.clientHeight + 1) return;
      }
      event.preventDefault();
      const intent = wheelIntent(event, window.devicePixelRatio || 1);
      const rect = board.getBoundingClientRect();
      const point: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
      if (intent.source === 'notch') {
        if (intent.kind === 'zoom') latest.current.zoomAtScreen(point, intent.factor);
        else latest.current.panBy(intent.delta, FEEL.notch);
        return;
      }
      frame.add(intent, point);
      scheduled ||= requestAnimationFrame(flush);
    };
    board.addEventListener('wheel', onWheel, { passive: false });
    return () => { board.removeEventListener('wheel', onWheel); cancelAnimationFrame(scheduled); };
  }, [host]);
}
