import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Note } from '../../../../shared/engine_contract';
import { fitAll, openingCamera, sameCamera, viewOf, type Rect } from '../../model/motion';
import { ViewMemory } from '../../model/view_memory';
import { useCanvasMotion } from './useCanvasMotion';
import { useCanvasWheel } from './useCanvasWheel';
import { useRevealSelection } from './useRevealSelection';

/** 카메라가 이만큼 멈춰 있으면 보던 화면을 저장한다(ms). */
const REMEMBER_DELAY = 300;

/**
 * 캔버스 카메라 파사드: 움직임·휠·선택 드러내기·전체 보기·100% 보기와 시작 위치·범위별 복원, 첫 연결 신호를 한곳에 묶는다.
 * 화면 조립(Canvas)은 이 반환값만 쓴다.
 */
export function useCanvasCamera(o: {
  host: RefObject<HTMLDivElement | null>; allNotes: Note[]; notes: Note[]; noteById: Map<string, Note>; scope: string | null;
  cardRects: Rect[]; selected: string[]; selectedRects: Rect[]; idle: boolean;
}) {
  const [memory] = useState(() => new ViewMemory(() => window.localStorage));
  const opening = (size: [number, number]) => openingCamera(o.cardRects, size, memory.get(o.scope));
  const motion = useCanvasMotion(o.host, opening);
  const { camera, animateTo, triggerLink } = motion;
  useCanvasWheel(o.host, motion);
  const single = o.selected.length === 1 && o.selectedRects.length === 1 ? { id: o.selected[0], rect: o.selectedRects[0] } : undefined;
  const viewport = (): [number, number] | null => { const board = o.host.current?.getBoundingClientRect(); return board?.width && board.height ? [board.width, board.height] : null; };
  const fitView = (onlySelection = false) => {
    const size = viewport(); const fit = size && fitAll(onlySelection ? o.selectedRects : o.cardRects, size);
    if (fit) animateTo(fit);
  };
  const resetZoom = () => {
    const size = viewport(); if (!size) return;
    const [width, height] = size;
    animateTo({ x: camera.x + width / camera.zoom / 2 - width / 2, y: camera.y + height / camera.zoom / 2 - height / 2, zoom: 1 });
  };

  // 화면에 보이는 범위와 카드. 범위가 바뀐 순간에는 떠나는 쪽을 가리킨다.
  const shown = useRef({ scope: o.scope, cards: o.cardRects });
  const remember = useEffectEvent(() => {
    const size = viewport(); const { scope, cards } = shown.current;
    const fit = size && fitAll(cards, size);
    if (!fit) return;
    const target = motion.motionTarget();
    // 전체 맞춤은 저장하지 않는다: 다음에 열 때 늘어난 메모까지 다시 맞춘다.
    if (sameCamera(target, fit)) memory.forget(scope);
    else memory.put(scope, viewOf(target, size));
  });
  const switchScope = useEffectEvent(() => {
    remember();
    motion.startCoast([0, 0]);
    const size = viewport(); const next = size && opening(size);
    if (next) animateTo(next);
  });
  useLayoutEffect(() => {
    if (shown.current.scope !== o.scope) switchScope();
    shown.current = { scope: o.scope, cards: o.cardRects };
  }, [o.scope, o.cardRects]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 카메라가 움직일 때마다 저장을 다시 미룬다.
  useEffect(() => {
    const timer = setTimeout(remember, REMEMBER_DELAY);
    return () => clearTimeout(timer);
  }, [camera]);
  // 움직이는 도중 창을 닫거나 화면을 떠나도 도착할 위치를 남긴다.
  useLayoutEffect(() => {
    const leave = () => remember();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
  const forgetDeleted = useEffectEvent(() => memory.keepOnly(o.allNotes.map((note) => note.id)));
  useEffect(() => forgetDeleted(), []);
  // 복귀 카드의 가림 여부는 이동이 끝날 위치에서 판단한다.
  const reveal = useRevealSelection(o.host, single, motion.motionTarget, animateTo, o.idle);

  // 처음 메모가 보일 때 기존 연결선에 신호를 한 번 흘려 방향을 알린다.
  const seededLinks = useRef(false);
  useEffect(() => {
    if (seededLinks.current || !o.notes.length) return;
    seededLinks.current = true;
    for (const note of o.notes) for (const target of note.canvas.next) if (o.noteById.has(target)) triggerLink(`${note.id}:${target}`, false);
  }, [o.notes, o.noteById, triggerLink]);

  return { motion, camera, triggerLink, reveal, fitView, resetZoom };
}
