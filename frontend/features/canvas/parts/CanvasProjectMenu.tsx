import type { Note } from '../../../shared/engine_contract';
import { AnchoredMenu } from '../../../shared/menu/AnchoredMenu';
import { canvasTitle } from '../model/labels';
import { markdownPreview } from '../../../shared/markdown/preview/model';
import { t } from '../../../shared/i18n';

export function CanvasProjectMenu({ projects, onMove }: { projects: Note[]; onMove: (projectId: string) => void }) {
  if (!projects.length) return null;
  return <AnchoredMenu label={t('canvas.moveToProjectMenu')} className="canvas-project-menu" trigger={{ className: 'inspector-action', title: t('canvas.moveToProjectHint'), children: t('canvas.moveToProject') }}>
    {(close) => projects.map((project) => {
      const hint = markdownPreview(project.text, 1).rows[0]?.text;
      return <button className="menu-row two-line" role="menuitem" key={project.id} onClick={() => { close(); onMove(project.id); }}>
        <span className={`inspector-dot ${project.color}`} aria-hidden="true"/>
        <span className="project-menu-copy"><span>{canvasTitle(project)}</span>{hint && <small className="menu-hint">{hint}</small>}</span>
      </button>;
    })}
  </AnchoredMenu>;
}
