import { Fragment, useState } from 'react';
import { useMenu } from '../../shared/menu/useMenu';
import { Icon } from '../../shared/Icon';
import { FORMAT_MENU_GROUPS, type FormatId, formatCommand, menuHint } from '../../shared/markdown/format_commands';

/** 마크다운 문법을 몰라도 서식을 고를 수 있는 메뉴. 고르면 단축키와 같은 명령을 커서 자리에 적용한다. */
export function FormatMenu({ onFormat }: { onFormat: (id: FormatId) => void }) {
  const [open, setOpen] = useState(false);
  const { root, trigger } = useMenu(open, () => setOpen(false));
  const choose = (id: FormatId) => { setOpen(false); onFormat(id); };
  return <div className="menu-anchor format-menu" ref={root}>
    <button ref={trigger} className="icon-button" title="서식" aria-label="서식" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="format"/></button>
    {open && <div className="menu-popover menu-surface" role="menu" aria-label="서식">
      {FORMAT_MENU_GROUPS.map((group, index) => <Fragment key={group.join()}>
        {index > 0 && <hr className="menu-divider"/>}
        {group.map((id) => {
          const { label, key, icon } = formatCommand(id);
          return <button key={id} className="menu-row" role="menuitem" onClick={() => choose(id)}><Icon name={icon} size={15}/><span>{label}</span><kbd className="menu-hint">{menuHint(key)}</kbd></button>;
        })}
      </Fragment>)}
    </div>}
  </div>;
}
