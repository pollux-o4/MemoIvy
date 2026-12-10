import { type ButtonHTMLAttributes, type ReactNode, type RefObject, useState } from 'react';
import { useMenu } from './useMenu';

type Trigger = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { ref?: RefObject<HTMLButtonElement | null> };

/**
 * 버튼과 거기 붙는 팝오버 메뉴. 열림·키보드는 useMenu, 자리는 menu.css `.is-anchored`가 맡고 호출자는 버튼과 항목만 정한다.
 * 메뉴가 배치에 끼지 않아 스크롤 영역 안에서도 잘리거나 내용을 밀지 않는다(UI-001).
 * shortcut: 메모 편집기 더보기 메뉴(EditorToolbar)는 #17 작업과 겹쳐 옮기지 않음, #17 병합 뒤 이 컴포넌트로 통합.
 */
export function AnchoredMenu({ label, className = '', trigger: { ref, className: triggerClass = '', ...button }, children }: {
  label: string; className?: string; trigger: Trigger; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const { root, trigger } = useMenu(open, close);
  return <div ref={root} className={`menu-anchor ${className}`.trim()}>
    <button type="button" {...button} className={`menu-trigger ${triggerClass}`.trim()} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
      ref={(element) => { trigger.current = element; if (ref) ref.current = element; }}/>
    {open && <div className="menu-surface menu-popover is-anchored" role="menu" aria-label={label}>{children(close)}</div>}
  </div>;
}
