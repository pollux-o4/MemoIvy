import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnchoredMenu } from '../../shared/menu/AnchoredMenu';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { Icon } from '../../shared/Icon';
import type { MemoStore } from '../../shared/useMemoivy';
import { t } from '../../shared/i18n';

export function NoteMenu({ id, title, store }: { id: string; title: string; store: MemoStore }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    <AnchoredMenu label={t('library.menuOf', { title })} className="card-menu-wrap" trigger={{ ref: trigger, className: 'icon-button note-more', 'aria-label': t('common.more'), title: t('common.more'), children: <Icon name="more" size={18}/> }}>
      {(close) => <>
        <button className="menu-row" role="menuitem" title={t('files.menuHint')} onClick={() => { close(); void store.bridge.openWindow('files').catch(() => undefined); }}><Icon name="files" size={16}/><span>{t('files.title')}</span></button>
        <hr className="menu-divider"/>
        <button className="menu-row destructive" role="menuitem" onClick={() => { close(); setConfirmDelete(true); }}><Icon name="trash" size={16}/><span>{t('common.deleteEllipsis')}</span></button>
      </>}
    </AnchoredMenu>
    {confirmDelete && createPortal(<ConfirmDialog question={t('delete.noteQuestion')} subject={title} detail={t('delete.noteDetail')} acceptLabel={t('common.delete')} onCancel={() => { setConfirmDelete(false); trigger.current?.focus(); }} onAccept={() => { setConfirmDelete(false); void store.removeNote(id).catch(() => undefined); }}/>, document.body)}
  </>;
}
