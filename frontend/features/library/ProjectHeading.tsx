import { childCountLabel } from '../../shared/hierarchy';
import { Icon } from '../../shared/Icon';
import type { MemoStore } from '../../shared/useMemoivy';
import { NoteMenu } from './NoteMenu';
import type { Note } from '../../shared/engine_contract';
import { progressLabel } from '../../shared/progress';
import { useProgress } from '../../shared/ProgressProvider';
import { TaskCountLabel, TaskProgress } from '../../shared/TaskProgress';
import { t } from '../../shared/i18n';

export function ProjectHeading({ id, label, childCount, note, store, onOpenNote, onOpenCanvas }: { id: string; label: string; childCount: number; note: Note; store: MemoStore; onOpenNote: (id: string) => void; onOpenCanvas: (id?: string) => void }) {
  const progress = useProgress();
  const level = progress.of(note);
  const text = progressLabel(note, progress);
  const hasTasks = level.total > 0;
  return <div className="project-heading">
    <button className="project-title" onClick={() => onOpenNote(id)}>
      <strong>
        <span className="project-folder" aria-hidden="true"><Icon name="project" size={16}/></span>
        <span className="project-name">{label}</span>
        {hasTasks && <TaskCountLabel progress={level} title={text.title} className="task-chip">{text.short}</TaskCountLabel>}
      </strong>
      {hasTasks && <TaskProgress className="library-progress" label={label} progress={level}/>}
      <span className="project-note-count">{childCountLabel(childCount)}</span>
    </button>
    <button className="icon-button enter-project" title={t('library.openProjectCanvas')} aria-label={t('library.openCanvasOf', { label })} onClick={() => onOpenCanvas(id)}><Icon name="enter" size={17}/></button>
    <NoteMenu id={id} title={label} store={store}/>
  </div>;
}
