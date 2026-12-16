import { useState } from 'react';
import { MorphMenu } from '../../shared/menu/MorphMenu';
import { useMenu } from '../../shared/menu/useMenu';
import { Icon } from '../../shared/Icon';
import { WindowHeader } from '../../shared/WindowHeader';
import type { Note } from '../../shared/engine_contract';
import type { MemoStore } from '../../shared/useMemoivy';
import { ColorPalette } from './ColorPalette';
import { t } from '../../shared/i18n';

export function EditorToolbar({ note, store, onClose, raw, onToggleRaw, onDelete, onColor, pinned }: {
  note: Note;
  /** 창 항상 위 고정 상태. 구독은 Editor 한 곳에서만 한다. */
  pinned: boolean;
  store: MemoStore;
  onClose: () => void;
  raw: boolean;
  onToggleRaw: () => void;
  onDelete: () => void;
  onColor: (color: string) => void;
}) {
  const [menu, setMenu] = useState(false);
  const { root, trigger } = useMenu(menu, () => setMenu(false));
  const togglePin = () => store.bridge.windowAction('toggle-always-on-top');
  const actions = <div className="editor-tools menu-anchor" ref={root}>
    <MorphMenu tone="quiet" className="note-nav" label={t('nav.menu')} title={t('nav.menuTitle')} trigger={() => <span className="morph-turn"><Icon name="compass"/></span>} choices={[
      { key: 'canvas', icon: 'canvas', label: t('nav.canvas'), onSelect: () => void store.bridge.openWindow('canvas', note.id) },
      { key: 'library', icon: 'note', label: t('nav.library'), onSelect: () => void store.bridge.openWindow('library') },
    ]}/>
    <ColorPalette color={note.color} onChange={onColor}/>
    <button ref={trigger} className="icon-button" title={t('common.more')} aria-label={t('common.more')} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more"/></button>
    {menu && <div className="menu-popover menu-surface" role="menu" aria-label={t('note.menu')}>
      <button className="menu-row" role="menuitemcheckbox" aria-checked={pinned} onClick={() => { togglePin(); setMenu(false); }}><Icon name="windowPin" size={15}/><span>{t('note.alwaysOnTop')}</span>{pinned && <Icon name="check" size={14}/>}</button>
      <button className="menu-row" role="menuitem" onClick={() => { onToggleRaw(); setMenu(false); }}><Icon name="source" size={15}/><span>{raw ? t('note.hideSource') : t('note.showSource')}</span><kbd className="menu-hint">Ctrl ⇧ M</kbd></button>
      <button className="menu-row" role="menuitem" onClick={() => { void store.bridge.openWindow('files'); setMenu(false); }}><Icon name="files" size={15}/><span>{t('files.title')}</span></button>
      <button className="menu-row destructive" role="menuitem" onClick={() => { setMenu(false); onDelete(); }}><Icon name="trash" size={15}/><span>{t('common.delete')}</span></button>
      <button className="menu-row" role="menuitem" onClick={() => { setMenu(false); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1' })); }}><Icon name="keyboard" size={15}/><span>{t('help.menuItem')}</span><kbd className="menu-hint">F1</kbd></button>
    </div>}
  </div>;

  return <WindowHeader
      className="editor-topbar"
      bridge={store.bridge}
      onClose={onClose}
      title={<span className="editor-title">{note.canvas.project ? t('kind.project') : t('kind.note')}</span>}
      actions={actions}
    />;
}
