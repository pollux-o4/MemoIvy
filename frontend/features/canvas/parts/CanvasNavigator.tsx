import { Icon } from '../../../shared/Icon';
import type { Note } from '../../../shared/engine_contract';
import { canvasTitle } from '../model/labels';
import { t } from '../../../shared/i18n';

export function CanvasNavigator({ path, shortcuts, scopedProject, onNavigate, onTogglePin }: {
  path: Note[];
  shortcuts: Note[];
  scopedProject?: Note;
  onNavigate: (id: string | null) => void;
  onTogglePin: (project: Note) => void;
}) {
  return <nav className="canvas-navigator-row" aria-label={t('canvas.path')}>
    <div className="canvas-navigator">
      <button className="canvas-home" title={t('canvas.topBoard')} aria-current={path.length === 0 ? 'page' : undefined} onClick={() => onNavigate(null)}><Icon name="home" size={16}/><span>{t('canvas.all')}</span></button>{path.map((item, index) => <span key={item.id}><i>›</i><button title={index === path.length - 1 ? t('canvas.leaveTitle') : canvasTitle(item)} aria-current={index === path.length - 1 ? 'page' : undefined} onClick={() => onNavigate(item.id)}>{canvasTitle(item)}</button></span>)}
      {scopedProject && <button className="canvas-pin" title={scopedProject.canvas.pinned ? t('canvas.unpin') : t('canvas.pin')} aria-label={scopedProject.canvas.pinned ? t('canvas.unpin') : t('canvas.pin')} onClick={() => onTogglePin(scopedProject)}>{scopedProject.canvas.pinned ? '★' : '☆'}</button>}
      {shortcuts.map((project) => <button className="canvas-shortcut" key={project.id} title={`${canvasTitle(project)} · ${project.canvas.pinned ? t('canvas.pinned') : t('canvas.frequent')}`} onClick={() => onNavigate(project.id)}>{project.canvas.pinned ? '★ ' : ''}{canvasTitle(project)}</button>)}
    </div>
  </nav>;
}
