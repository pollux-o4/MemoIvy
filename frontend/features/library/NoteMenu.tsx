import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnchoredMenu } from '../../shared/menu/AnchoredMenu';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { Icon } from '../../shared/Icon';
import type { MemoStore } from '../../shared/useMemoivy';

export function NoteMenu({ id, title, store }: { id: string; title: string; store: MemoStore }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    <AnchoredMenu label={`${title} 메뉴`} className="card-menu-wrap" trigger={{ ref: trigger, className: 'icon-button note-more', 'aria-label': '더 보기', title: '더 보기', children: <Icon name="more" size={18}/> }}>
      {(close) => <>
        <button className="menu-row" role="menuitem" title="메모에 넣은 이미지와 사용처" onClick={() => { close(); void store.bridge.openWindow('files').catch(() => undefined); }}><Icon name="files" size={16}/><span>파일</span></button>
        <hr className="menu-divider"/>
        <button className="menu-row destructive" role="menuitem" onClick={() => { close(); setConfirmDelete(true); }}><Icon name="trash" size={16}/><span>삭제…</span></button>
      </>}
    </AnchoredMenu>
    {confirmDelete && createPortal(<ConfirmDialog question="이 메모를 삭제할까요?" subject={title} detail="삭제한 메모는 복구할 수 없습니다." acceptLabel="삭제" onCancel={() => { setConfirmDelete(false); trigger.current?.focus(); }} onAccept={() => { setConfirmDelete(false); void store.removeNote(id).catch(() => undefined); }}/>, document.body)}
  </>;
}
