import { ConfirmDialog } from '../../../shared/ConfirmDialog';
import type { Note } from '../../../shared/engine_contract';
import { canvasTitle } from '../model/labels';
import { t } from '../../../shared/i18n';

/** 캔버스 메모 삭제 확인. 연결이 함께 사라지면 그 사실을 알린다. */
export function CanvasDeleteDialog({ ids, notes, onCancel, onAccept }: { ids: string[]; notes: Note[]; onCancel: () => void; onAccept: () => void }) {
  const hasLinks = ids.length > 1 || notes.some((note) => ids.includes(note.id) && note.canvas.next.length > 0 || note.canvas.next.some((target) => ids.includes(target)));
  const subject = ids.length === 1 ? notes.find((note) => note.id === ids[0]) : undefined;
  return <ConfirmDialog
    question={ids.length === 1 ? t('delete.noteQuestion') : t('delete.notesQuestion', { count: ids.length })}
    subject={subject ? canvasTitle(subject) : undefined}
    detail={hasLinks ? t('delete.canvasDetailLinks') : t('delete.canvasDetail')}
    acceptLabel={t('common.delete')} onCancel={onCancel} onAccept={onAccept}/>;
}
