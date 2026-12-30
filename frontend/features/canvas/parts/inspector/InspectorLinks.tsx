import type { Ref } from 'react';
import type { Note } from '../../../../shared/engine_contract';
import { Icon } from '../../../../shared/Icon';
import { canvasTitle } from '../../model/labels';
import { LinkPicker } from './LinkPicker';
import { t } from '../../../../shared/i18n';

/**
 * 3층 · 흐름: 이전 → 이 메모 → 다음. 연결이 없으면 추가 칸만 보인다. 신호는 다음 메모가 있을 때만.
 * 가지 개요에 들어오는 연결과 나무 자식을 표시한다. 나머지 나가는 연결은 여기서 관리한다.
 * 하위 가지 버튼은 캔버스 Tab의 보이는 입구: 단축키를 모르는 사람도 마인드맵을 시작하고, 제목에서 Tab을 배운다.
 */
export function InspectorLinks({ note, notes, incomingInOutline, childrenInOutline, onSelect, openLinkPicker, onToggleLink, onSignal, onAddBranch }: {
  openLinkPicker: Ref<() => void>;
  note: Note; notes: Note[]; incomingInOutline?: boolean; childrenInOutline?: ReadonlySet<string>; onSelect: (id: string) => void; onToggleLink: (note: Note, id: string) => void; onSignal: () => void; onAddBranch: () => void;
}) {
  const linkedOut = note.canvas.next.flatMap((id) => notes.find((item) => item.id === id) ?? []);
  const incoming = incomingInOutline ? [] : notes.filter((item) => item.canvas.next.includes(note.id));
  const outgoing = linkedOut.filter((item) => !childrenInOutline?.has(item.id));
  const candidates = notes.filter((item) => item.id !== note.id && !note.canvas.next.includes(item.id));
  return <section className="inspector-group" aria-label={t('inspector.links')}>
    <header><b>{t('inspector.links')}</b><span className="inspector-actions">
      {linkedOut.length > 0 && <button className="inspector-mini" title={t('inspector.signalHint')} onClick={onSignal}><Icon name="signal" size={13}/>{t('inspector.signal')}</button>}
      <button className="inspector-mini" title={t('inspector.addBranchHint')} aria-keyshortcuts="Tab" onClick={onAddBranch}><Icon name="plus" size={13}/>{t('inspector.addBranch')}<kbd className="inspector-kbd">Tab</kbd></button>
    </span></header>
    {incoming.length > 0 && <div className="inspector-chips" role="group" aria-label={t('inspector.previousNotes')}><small>{t('inspector.previous')}</small>{incoming.map((item) =>
      <button className="inspector-chip" key={item.id} title={canvasTitle(item)} onClick={() => onSelect(item.id)}>{canvasTitle(item)}</button>)}</div>}
    {outgoing.length > 0 && <div className="inspector-chips" role="group" aria-label={t('inspector.nextNotes')}><small>{t('inspector.next')}</small>{outgoing.map((item) =>
      <span className="inspector-chip removable" key={item.id}>
        <button title={canvasTitle(item)} onClick={() => onSelect(item.id)}>{canvasTitle(item)}</button>
        <button className="inspector-disconnect" aria-label={t('inspector.unlink', { title: canvasTitle(item) })} title={t('inspector.unlinkHint')} onClick={() => onToggleLink(note, item.id)}><Icon name="close" size={11}/></button>
      </span>)}</div>}
    {candidates.length > 0 && <LinkPicker ref={openLinkPicker} candidates={candidates} onPick={(id) => onToggleLink(note, id)}/>}
  </section>;
}
