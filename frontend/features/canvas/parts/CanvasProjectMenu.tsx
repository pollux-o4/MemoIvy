import type { Note } from '../../../shared/engine_contract';
import { AnchoredMenu } from '../../../shared/menu/AnchoredMenu';
import { canvasTitle } from '../model/labels';
import { markdownPreview } from '../../../shared/markdown/preview/model';

export function CanvasProjectMenu({ projects, onMove }: { projects: Note[]; onMove: (projectId: string) => void }) {
  if (!projects.length) return null;
  return <AnchoredMenu label="옮길 프로젝트 선택" className="canvas-project-menu" trigger={{ className: 'inspector-action', title: '카드를 프로젝트 카드 위에 끌어 놓아도 옮겨져요', children: '프로젝트로 옮기기' }}>
    {(close) => projects.map((project) => {
      const hint = markdownPreview(project.text, 1).rows[0]?.text;
      return <button className="menu-row two-line" role="menuitem" key={project.id} onClick={() => { close(); onMove(project.id); }}>
        <span className={`inspector-dot ${project.color}`} aria-hidden="true"/>
        <span className="project-menu-copy"><span>{canvasTitle(project)}</span>{hint && <small className="menu-hint">{hint}</small>}</span>
      </button>;
    })}
  </AnchoredMenu>;
}
