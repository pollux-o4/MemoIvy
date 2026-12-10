import { useState } from 'react';
import { MorphMenu } from '../../shared/menu/MorphMenu';
import { useMenu } from '../../shared/menu/useMenu';
import { Icon } from '../../shared/Icon';
import { WindowHeader } from '../../shared/WindowHeader';
import type { Note } from '../../shared/engine_contract';
import type { MemoStore } from '../../shared/useMemoivy';
import { ColorPalette } from './ColorPalette';
import { FormatMenu } from './FormatMenu';
import type { FormatId } from '../../shared/markdown/format_commands';

export function EditorToolbar({ note, store, onClose, raw, onToggleRaw, onDelete, onColor, onFormat, pinned }: {
  note: Note;
  /** 창 항상 위 고정 상태. 구독은 Editor 한 곳에서만 한다. */
  pinned: boolean;
  store: MemoStore;
  onClose: () => void;
  raw: boolean;
  onToggleRaw: () => void;
  onDelete: () => void;
  onColor: (color: string) => void;
  onFormat: (id: FormatId) => void;
}) {
  const [menu, setMenu] = useState(false);
  const { root, trigger } = useMenu(menu, () => setMenu(false));
  const togglePin = () => store.bridge.windowAction('toggle-always-on-top');
  const actions = <div className="editor-tools menu-anchor" ref={root}>
    <FormatMenu onFormat={onFormat}/>
    <MorphMenu tone="quiet" className="note-nav" label="이동" title="캔버스나 메모 목록으로 이동" trigger={() => <span className="morph-turn"><Icon name="compass"/></span>} choices={[
      { key: 'canvas', icon: 'canvas', label: '캔버스', onSelect: () => void store.bridge.openWindow('canvas', note.id) },
      { key: 'library', icon: 'note', label: '메모 목록', onSelect: () => void store.bridge.openWindow('library') },
    ]}/>
    <ColorPalette color={note.color} onChange={onColor}/>
    <button ref={trigger} className="icon-button" title="더보기" aria-label="더보기" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more"/></button>
    {menu && <div className="menu-popover menu-surface" role="menu" aria-label="메모 메뉴">
      <button className="menu-row" role="menuitemcheckbox" aria-checked={pinned} onClick={() => { togglePin(); setMenu(false); }}><Icon name="windowPin" size={15}/><span>항상 위에 고정</span>{pinned && <Icon name="check" size={14}/>}</button>
      <button className="menu-row" role="menuitem" onClick={() => { onToggleRaw(); setMenu(false); }}><Icon name="source" size={15}/><span>원문 {raw ? '숨기기' : '보기'}</span><kbd className="menu-hint">Ctrl ⇧ M</kbd></button>
      <button className="menu-row" role="menuitem" onClick={() => { void store.bridge.openWindow('files'); setMenu(false); }}><Icon name="files" size={15}/><span>파일</span></button>
      <button className="menu-row destructive" role="menuitem" onClick={() => { setMenu(false); onDelete(); }}><Icon name="trash" size={15}/><span>삭제</span></button>
      <button className="menu-row" role="menuitem" onClick={() => { setMenu(false); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1' })); }}><Icon name="keyboard" size={15}/><span>단축키·서식 도움말</span><kbd className="menu-hint">F1</kbd></button>
    </div>}
  </div>;

  return <WindowHeader
      className="editor-topbar"
      bridge={store.bridge}
      onClose={onClose}
      title={<span className="editor-title">{note.canvas.project ? '프로젝트' : '메모'}</span>}
      actions={actions}
    />;
}
