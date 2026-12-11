import type { Note } from '../../../shared/engine_contract';
import { titleOf } from '../../../shared/model';
import { t } from '../../../shared/i18n';

export function canvasTitle(note: Note): string {
  return note.text.trim() ? titleOf(note) : note.canvas.project ? t('project.untitled') : t('note.empty');
}
