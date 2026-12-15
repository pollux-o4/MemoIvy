import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Asset } from '../../shared/engine_contract';
import { WindowHeader } from '../../shared/WindowHeader';
import { Icon } from '../../shared/Icon';
import { titleOf } from '../../shared/model';
import type { MemoStore } from '../../shared/useMemoivy';
import { ImageViewer } from '../../shared/ImageViewer';
import { useAssetUrls } from '../../shared/useAssetUrls';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { daysAgo, readableBytes, reference, usersByAsset } from './files_model';
import './files.css';
import { t } from '../../shared/i18n';

export function Files({ store, onClose, onOpenNote, initialTab = 'used' }: { store: MemoStore; onClose: () => void; onOpenNote: (id: string) => void; initialTab?: 'used' | 'unused' }) {
  const [tab, setTab] = useState<'used' | 'unused'>(initialTab);
  const [selected, setSelected] = useState<string | null>(null);
  const urls = useAssetUrls(store);
  const [confirm, setConfirm] = useState<'one' | 'all' | null>(null);
  const [viewing, setViewing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [autoPrune, setAutoPrune] = useState(Boolean(store.snapshot?.preferences?.autoPrune));
  const gridRef = useRef<HTMLElement>(null);
  const confirmTrigger = useRef<HTMLElement | null>(null);
  const noteById = useMemo(() => new Map(store.notes.map((note) => [note.id, note])), [store.notes]);
  const { assetById, used, unused } = useMemo(() => {
    const users = usersByAsset(store.notes);
    const byId = new Map<string, Asset & { usedBy: string[] }>();
    const usedAssets: Array<Asset & { usedBy: string[] }> = [];
    const unusedAssets: Array<Asset & { usedBy: string[] }> = [];
    for (const asset of store.assets) {
      const enriched = { ...asset, usedBy: users.get(asset.id) ?? [] };
      byId.set(asset.id, enriched);
      if (enriched.usedBy.length > 0) usedAssets.push(enriched);
      else unusedAssets.push(enriched);
    }
    return { assetById: byId, used: usedAssets, unused: unusedAssets };
  }, [store.assets, store.notes]);
  const visible = tab === 'used' ? used : unused;
  const active = (selected ? assetById.get(selected) : undefined) ?? visible[0];
  const lastNote = active?.usedBy[0] ?? active?.lastNote ?? undefined;
  const lastNoteItem = lastNote ? noteById.get(lastNote) : undefined;

  useEffect(() => setAutoPrune(Boolean(store.snapshot?.preferences?.autoPrune)), [store.snapshot?.preferences?.autoPrune]);
  useEffect(() => { if (!confirm) confirmTrigger.current?.focus(); }, [confirm]);

  const removeOne = async (asset: Asset) => {
    try { await store.request('deleteAsset', { id: asset.id }); setSelected(null); setMessage(t('files.deleted')); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    setConfirm(null);
  };
  const removeAll = async () => {
    for (const asset of unused) {
      try { await store.request('deleteAsset', { id: asset.id }); }
      catch (error) { setMessage(error instanceof Error ? error.message : String(error)); setConfirm(null); return; }
    }
    setMessage(t('files.deletedUnused'));
    setConfirm(null);
    setSelected(null);
  };
  const setAutoPruneValue = async (value: boolean) => {
    setAutoPrune(value);
    try { await store.request('preference', { key: 'autoPrune', value }); }
    catch (error) { setAutoPrune(!value); setMessage(error instanceof Error ? error.message : String(error)); }
  };
  const openViewer = () => setViewing(true);
  const moveGridFocus = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const columns = Math.max(1, Math.floor(((gridRef.current?.clientWidth ?? 128) - 24) / 128));
    const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -columns : event.key === 'ArrowDown' ? columns : 0;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : index + delta;
    if (target < 0 || target >= visible.length || target === index) return;
    setSelected(visible[target].id);
    gridRef.current?.querySelectorAll<HTMLButtonElement>('.asset-tile')[target]?.focus();
  };
  const copyReference = async (asset: Asset) => {
    try { await navigator.clipboard?.writeText(reference(asset)); setMessage(t('files.copied')); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };

  return <div className="files-screen">
    <WindowHeader className="files-header" title={<h1 className="files-title">{t('files.title')}</h1>} bridge={store.bridge} onClose={onClose}/>
    <div className="files-toolbar">
      <div className="segmented view-tabs" role="group" aria-label={t('files.view')}><button type="button" aria-pressed={tab === 'used'} className={tab === 'used' ? 'selected' : ''} onClick={() => { setSelected(null); setTab('used'); }}>{t('files.used')} <b>{used.length}</b></button><button type="button" aria-pressed={tab === 'unused'} className={tab === 'unused' ? 'selected' : ''} onClick={() => { setSelected(null); setTab('unused'); }}>{t('files.unused')} <b>{unused.length}</b></button></div>
      {tab === 'unused' && <><label className="toggle-row" title={t('files.autoPruneHint')}><input type="checkbox" checked={autoPrune} onChange={(event) => void setAutoPruneValue(event.target.checked)}/><span className="toggle-slider"/><span>{t('files.autoPrune')}</span></label>{unused.length > 0 && <button className="danger-quiet" onClick={(event) => { confirmTrigger.current = event.currentTarget; setConfirm('all'); }}>{t('files.deleteAllUnused')}</button>}</>}
    </div>
    <div className="files-layout">
      <section ref={gridRef} className="asset-grid" aria-label={tab === 'used' ? t('files.usedFiles') : t('files.unusedFiles')}>
        {visible.map((asset, index) => <button key={asset.id} type="button" tabIndex={asset.id === active?.id ? 0 : -1} className={`asset-tile${asset.id === active?.id ? ' selected' : ''}`} onClick={() => setSelected(asset.id)} onKeyDown={(event) => moveGridFocus(event, index)} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', reference(asset))} title={`${asset.name} · ${readableBytes(asset.bytes)}`} aria-label={asset.name}>
          <span className="asset-thumb">{urls[asset.id] ? <img src={urls[asset.id]} alt=""/> : <Icon name="file" size={26}/>}</span>
        </button>)}
        {visible.length === 0 && <div className="files-empty">{tab === 'used' ? t('files.emptyUsed') : t('files.emptyUnused')}</div>}
      </section>
      {active && <aside key={active.id} className="asset-detail">
        <div className="asset-preview">{urls[active.id] ? <img src={urls[active.id]} alt={active.name}/> : <div className="asset-placeholder"><Icon name="file" size={38}/><span>{t('files.previewFailed')}</span></div>}</div>
        <div className="asset-info">
          <p className="asset-meta">{readableBytes(active.bytes)} · {t('files.added', { when: daysAgo(active.added) })}</p>
          <h2>{active.usedBy.length ? t('files.usedBy') : active.unusedSince ? `${t('files.lastUsed')} · ${daysAgo(active.unusedSince)}` : t('files.lastUsed')}</h2>
          <div className="asset-notes">{active.usedBy.length ? active.usedBy.map((id) => {
            const note = noteById.get(id);
            return note && <button key={id} title={titleOf(note)} onClick={() => onOpenNote(id)}>{titleOf(note)}</button>;
          }) : lastNote ? lastNoteItem ? <button title={titleOf(lastNoteItem)} onClick={() => onOpenNote(lastNote)}>{titleOf(lastNoteItem)}</button> : <span>{t('files.deletedNote')}</span> : <span>{t('files.neverUsed')}</span>}</div>
          <div className="asset-actions">
            <button title={t('image.enlarge')} onClick={openViewer}><Icon name="expand" size={16}/> {t('image.enlarge')}</button>
            <button title={t('files.copyReferenceHint')} onClick={() => void copyReference(active)}><Icon name="copy" size={16}/> {t('files.copyReference')}</button>
            {!active.usedBy.length && <button className="asset-delete" onClick={(event) => { confirmTrigger.current = event.currentTarget; setConfirm('one'); }}><Icon name="trash" size={16}/> {t('common.deleteEllipsis')}</button>}
          </div>
        </div>
      </aside>}
    </div>
    {message && <div className="toast" role="status">{message}<button aria-label={t('common.close')} onClick={() => setMessage(null)}><Icon name="close" size={15}/></button></div>}
    {viewing && active && urls[active.id] && <ImageViewer src={urls[active.id]} alt={active.name} onClose={() => setViewing(false)}/>}
    {confirm && <ConfirmDialog
      question={confirm === 'one' ? t('files.deleteOne') : t('files.deleteUnused', { count: unused.length })}
      detail={confirm === 'one' ? t('files.deleteDetail') : t('files.deleteUnusedDetail')}
      acceptLabel={t('common.delete')}
      onCancel={() => setConfirm(null)}
      onAccept={() => confirm === 'one' && active ? void removeOne(active) : void removeAll()}
    />}
  </div>;
}
