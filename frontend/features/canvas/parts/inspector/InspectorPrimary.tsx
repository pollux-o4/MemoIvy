import { childCountLabel } from '../../../../shared/hierarchy';
import type { Note } from '../../../../shared/engine_contract';
import { Icon } from '../../../../shared/Icon';
import { keyCap, type OpenAction, type OpenActionId, openActionTitle, openActions } from '../../model/open_actions';
import { t } from '../../../../shared/i18n';

/** 2층 · 상태와 주 동작: 한눈에 보는 상태 한 줄 + 가장 흔한 동작 하나(들어가기·열기), 프로젝트는 아래 행에 보조 '메모로 열기'. 완료는 상태 옆 토글. */
export function InspectorPrimary({ note, childCount, tasks, onAction, onToggleDone }: {
  note: Note; childCount: number; tasks?: { short: string; title: string };
  /** 여는 동작별 처리. 카드 메뉴처럼 동작 id로 고른다. */
  onAction: Record<OpenActionId, () => void>; onToggleDone: () => void;
}) {
  const project = Boolean(note.canvas.project);
  const facts = [project && childCountLabel(childCount), tasks && t(project ? 'progress.doneShort' : 'progress.todoShort', { short: tasks.short })].filter(Boolean).join(' · ');
  return <section className="inspector-primary">
    <div className="inspector-status">
      <span title={tasks?.title}>{facts || (project ? t('project.empty') : t('task.none'))}</span>
      <button className="inspector-done" aria-pressed={note.canvas.done} title={t('inspector.toggleDoneTitle')} onClick={onToggleDone}>
        <Icon name="check" size={13}/>{note.canvas.done ? t('inspector.isDone') : t('inspector.markDone')}
      </button>
    </div>
    <div className="inspector-actions-stack">
      {openActions(project).map((action, index) => <InspectorAction key={action.id} action={action} primary={index === 0} onClick={onAction[action.id]}/>)}
    </div>
  </section>;
}

/** 인스펙터 동작 한 줄: 이름·아이콘·단축키는 openActions가 정하고, 여기서는 강조(primary)만 정한다. 기본 모양은 정리 줄과 같은 .inspector-action. */
function InspectorAction({ action, primary, onClick }: { action: OpenAction; primary: boolean; onClick: () => void }) {
  return <button className={primary ? 'inspector-action primary' : 'inspector-action'} aria-keyshortcuts={action.shortcut} title={openActionTitle(action)} onClick={onClick}>
    <Icon name={action.icon} size={15}/><span>{action.label}</span><kbd className="inspector-kbd" aria-hidden>{keyCap(action.shortcut)}</kbd>
  </button>;
}
