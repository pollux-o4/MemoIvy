import { type RefObject, useEffect, useRef } from 'react';
import type { Note } from '../../../../shared/engine_contract';
import { cameraOf, viewOf, type Rect } from '../../model/motion';
import { fitAll } from '../../model/view';
import { useCanvasMotion } from './useCanvasMotion';
import { useCanvasWheel } from './useCanvasWheel';
import { useRememberedView, useViewPolicy } from './useRememberedView';
import { useRevealSelection } from './useRevealSelection';

/**
 * 캔버스 카메라 파사드: 움직임·휠·선택 드러내기·전체 보기·100% 보기와 시작 위치·범위별 복원, 첫 연결 신호를 한곳에 묶는다.
 * 화면 조립(Canvas)은 이 반환값만 쓴다.
 */
export function useCanvasCamera(o: {
  host: RefObject<HTMLDivElement | null>; allNotes: Note[]; notes: Note[]; noteById: Map<string, Note>; scope: string | null;
  cardRects: Rect[]; selected: string[]; selectedRects: Rect[]; idle: boolean;
}) {
  const shown = { scope: o.scope, cards: o.cardRects };
  const { memory, policy } = useViewPolicy(shown, () => o.allNotes.map((note) => note.id));
  const motion = useCanvasMotion(o.host, policy);
  useRememberedView(shown, motion, memory, policy);
  const { camera, animateTo, triggerLink } = motion;
  useCanvasWheel(o.host, motion);
  const single = o.selected.length === 1 && o.selectedRects.length === 1 ? { id: o.selected[0], rect: o.selectedRects[0] } : undefined;
  const fitView = (onlySelection = false) => {
    const size = motion.measured(); const fit = size && fitAll(onlySelection ? o.selectedRects : o.cardRects, size);
    if (fit) animateTo(fit);
  };
  const resetZoom = () => {
    const size = motion.measured();
    if (size) animateTo(cameraOf({ ...viewOf(camera, size), zoom: 1 }, size));
  };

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
