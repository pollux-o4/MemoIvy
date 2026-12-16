import { childCountLabel } from '../../../../shared/hierarchy';
import type { Progress, progressLabel } from '../../../../shared/progress';
import { TaskCountLabel, TaskProgress } from '../../../../shared/TaskProgress';
import { t } from '../../../../shared/i18n';

export function CardSummary({ label, childCount, progress, text }: { label: string; childCount?: number; progress: Progress; text: ReturnType<typeof progressLabel> }) {
  const project = childCount !== undefined;
  return <>
    <div className={project ? 'canvas-project-meta' : 'canvas-card-meta'}>
      {project && <small><b>{childCountLabel(childCount)}</b></small>}
      {progress.total > 0 && <small><TaskCountLabel progress={progress} title={text.title}>{t(project ? 'progress.doneShort' : 'progress.todoShort', { short: text.short })}</TaskCountLabel></small>}
    </div>
    {progress.total > 0 && <TaskProgress className="canvas-card-progress" label={label} progress={progress}/>}
  </>;
}
