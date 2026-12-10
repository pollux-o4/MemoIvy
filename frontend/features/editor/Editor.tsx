import { type CSSProperties, useEffect, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import { Icon } from '../../shared/Icon';
import { noteColor } from '../../shared/model';
import { useSaveLabel } from '../../shared/useSaveLabel';
import type { MemoStore } from '../../shared/useMemoivy';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { ImageViewer } from '../../shared/ImageViewer';
import { EditorContent } from './EditorContent';
import { EditorToolbar } from './EditorToolbar';
import { MarkdownSurface } from '../../shared/markdown/surface/MarkdownSurface';
import { useEditorAssets } from './useEditorAssets';
import { useWindowState } from '../../shared/useWindowState';
import { useNoteDraft } from './useNoteDraft';
import { activeFormats, FORMAT_COMMANDS } from '../../shared/markdown/surface/format_registry';
import { type FormatId, LINE_FORMATS } from '../../shared/markdown/format_commands';
import type { EditorState } from '@codemirror/state';
import { LineFormatBar } from './LineFormatBar';

export function Editor({ store, noteId, onClose }: { store: MemoStore; noteId: string; onClose: () => void }) {
  const note = store.notes.find((item) => item.id === noteId);
  const draft = useNoteDraft(store, note);
  const [raw, setRaw] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [lineFormats, setLineFormats] = useState<ReadonlySet<FormatId>>(() => new Set());
  const { assetUrls, editorView, addFile } = useEditorAssets(store, draft.change, () => draft.latest.current);
  const saveLabel = useSaveLabel(store.saving || draft.dirty);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.isComposing || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey && event.key.toLowerCase() === 'm') { event.preventDefault(); setRaw((mode) => !mode); }
      if (!event.shiftKey && event.key.toLowerCase() === 'w') {
        event.preventDefault();
        void draft.save().then((saved) => { if (saved) onClose(); });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [draft.save, onClose]);

  const changeColor = (color: string) => note && void store.updateNote(note, undefined, undefined, color).catch((reason) => draft.setError(String(reason)));
  const deleteNote = async () => {
    if (!note) return;
    try { await store.removeNote(note.id); setDeleteConfirm(false); onClose(); }
    catch (reason) { draft.setError(reason instanceof Error ? reason.message : String(reason)); setDeleteConfirm(false); }
  };
  const applyFormat = (id: FormatId) => { const view = editorView.current; if (view) FORMAT_COMMANDS[id].run(view); };
  // 키 입력마다 다시 그리지 않도록 커서 줄 서식이 실제로 바뀔 때만 상태를 고친다.
  const trackLineFormats = (state: EditorState) => setLineFormats((current) => {
    const next = activeFormats(state, LINE_FORMATS);
    return next.size === current.size && [...next].every((id) => current.has(id)) ? current : next;
  });
  const hasLinks = note && (note.canvas.next.length > 0 || store.notes.some((item) => item.canvas.next.includes(note.id)));

  const { alwaysOnTop } = useWindowState(store.bridge);
  if (!note) return <div className="editor-screen"><div className="editor-topbar"><button className="icon-button" onClick={onClose}><Icon name="close"/></button><span>메모를 찾을 수 없습니다</span></div></div>;

  const accent = noteColor(note.color).accent;
  return <div className={`editor-screen note-${note.color}${alwaysOnTop ? ' is-pinned' : ''}`} style={{ '--note-accent': accent, '--markdown-code-tint': accent } as CSSProperties}>
    <EditorToolbar note={note} pinned={alwaysOnTop} store={store} onClose={onClose} raw={raw} onToggleRaw={() => setRaw(!raw)} onDelete={() => setDeleteConfirm(true)} onColor={changeColor}/>
    <EditorContent onFile={(file, drop) => void addFile(file, draft.setError, drop)}>
      <MarkdownSurface
        value={draft.draft}
        onChange={draft.change}
        raw={raw}
        assetUrls={assetUrls}
        onReady={(view: EditorView | null) => {
          editorView.current = view;
          if (view) {
            view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: false });
            view.focus();
          }
        }}
        onComposing={draft.updateComposing}
        onExternal={(url) => { void store.bridge.openExternal(url); }}
        onViewImage={setViewingImage}
        onStateChange={trackLineFormats}
      />
    </EditorContent>
    <footer className={`editor-status${draft.error ? ' save-error' : ''}`}>
      {draft.error ? <>
        <span role="alert">{draft.conflict ? draft.error : `저장하지 못했어요. ${draft.error}`}</span>
        {draft.conflict ? <>
          <button className="primary" title="다른 창에서 고친 내용은 사라집니다" onClick={() => void draft.overwriteDraft()}>여기 쓴 내용 남기기</button>
          <button title="이 창에서 고친 내용은 사라집니다" onClick={draft.useRemoteVersion}>다른 창 내용으로 바꾸기</button>
        </> : <button className="primary" onClick={() => void draft.save()}>다시 시도</button>}
      </> : <>
        <span key={saveLabel} className="save-label">{saveLabel}</span>
        <LineFormatBar active={lineFormats} onFormat={applyFormat}/>
      </>}
    </footer>
    {viewingImage && assetUrls[viewingImage] && <ImageViewer src={assetUrls[viewingImage]} alt={store.assets.find((asset) => asset.id === viewingImage)?.name ?? '이미지'} onClose={() => setViewingImage(null)}/>}
    {deleteConfirm && <ConfirmDialog
      question="이 메모를 삭제할까요?"
      detail={hasLinks ? '삭제한 메모는 복구할 수 없습니다. 내용과 연결이 모두 사라져요.' : '삭제한 메모는 복구할 수 없습니다.'}
      acceptLabel="삭제"
      onCancel={() => setDeleteConfirm(false)}
      onAccept={() => void deleteNote()}
    />}
  </div>;
}
