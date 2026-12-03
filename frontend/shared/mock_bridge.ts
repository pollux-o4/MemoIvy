import type { DesktopBridge, EngineEvent, EngineResult, Note, Snapshot, WindowState } from './engine_contract';
import { emptyCanvas } from './model';
import visualFixture from '../../fixtures/visual-notebook.json';

export const fixtureNoteIds = {
  ideas: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  connect: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  project: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  daily: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
} as const;
const sampleNotes = visualFixture as unknown as Note[];
type CanvasPatch = { id: string; canvas: Partial<Note['canvas']> };
/** canvas·restore가 함께 쓰는 패치 적용. 패치를 id로 색인해 O(메모 + 패치). */
const patchCanvas = (notes: Note[], patches: CanvasPatch[]) => {
  const byId = new Map(patches.map((patch) => [patch.id, patch.canvas]));
  return notes.map((note) => byId.has(note.id) ? { ...note, canvas: { ...note.canvas, ...byId.get(note.id) } } : note);
};

export function createMockBridge(initial?: Snapshot): DesktopBridge {
  let snapshot: Snapshot = initial ?? { notes: structuredClone(sampleNotes), assets: [], revision: 1, savedRevision: 1, preferences: { expandedProjects: [], expandedNotes: [], navigation: {}, autoPrune: false } };
  let windowState: WindowState = { maximized: false, rounded: true, alwaysOnTop: false };
  const listeners = new Set<(event: EngineEvent) => void>();
  const windowStateListeners = new Set<(state: WindowState) => void>();
  const assetData = new Map<string, { data: string; mime: string }>();
  const publish = () => { for (const listener of listeners) listener({ version: 1, event: 'snapshot', snapshot: structuredClone(snapshot) }); };
  const publishWindowState = () => { for (const listener of windowStateListeners) listener({ ...windowState }); };
  const update = (mutate: () => EngineResult): EngineResult => {
    const result = mutate();
    snapshot = { ...snapshot, revision: snapshot.revision + 1, savedRevision: snapshot.revision + 1 };
    result.snapshot = structuredClone(snapshot);
    publish();
    return result;
  };
  const bridge: DesktopBridge = {
    async request(op, params = {}) {
      if (op === 'snapshot' || op === 'flush') return { snapshot: structuredClone(snapshot) };
      if (['create', 'update', 'delete', 'canvas', 'restore', 'importAsset', 'deleteAsset', 'preference'].includes(op) && params.baseRevision !== snapshot.revision) {
        const conflict = new Error('다른 창에서 메모가 변경되었습니다. 초안을 확인하고 다시 시도해 주세요.') as Error & { code: string; snapshot: Snapshot };
        conflict.code = 'CONFLICT'; conflict.snapshot = structuredClone(snapshot); throw conflict;
      }
      if (op === 'create') {
        return update(() => {
          const note: Note = {
            id: crypto.randomUUID(),
            text: String(params.text ?? ''),
            color: String(params.color ?? 'yellow'),
            modified: Math.floor(Date.now() / 1000),
            canvas: { ...emptyCanvas(), parent: (params.parent as string | null | undefined) ?? null, project: Boolean(params.project), position: (params.position as [number, number] | null | undefined) ?? null },
          };
          snapshot = { ...snapshot, notes: [note, ...snapshot.notes] };
          return { note };
        });
      }
      if (op === 'update') {
        return update(() => {
          const id = String(params.id);
          const note = snapshot.notes.find((item) => item.id === id);
          if (!note) throw new Error('메모를 찾을 수 없습니다.');
          const next = { ...note, ...(typeof params.text === 'string' ? { text: params.text } : {}), ...(typeof params.color === 'string' ? { color: params.color } : {}), ...(params.canvas ? { canvas: { ...note.canvas, ...(params.canvas as object) } } : {}), modified: Math.floor(Date.now() / 1000) };
          snapshot = { ...snapshot, notes: snapshot.notes.map((item) => item.id === id ? next : item) };
          return { note: next };
        });
      }
      if (op === 'delete') {
        return update(() => {
          const ids = new Set((params.ids as string[] | undefined) ?? [String(params.id)]);
          const parents = new Map(snapshot.notes.filter((note) => ids.has(note.id)).map((note) => [note.id, note.canvas.parent ?? null]));
          const survivor = (id: string | null | undefined): string | null => (id && parents.has(id) ? survivor(parents.get(id)) : id ?? null);
          snapshot = { ...snapshot, notes: snapshot.notes.filter((note) => !ids.has(note.id)).map((note) => ({ ...note, canvas: { ...note.canvas, parent: survivor(note.canvas.parent), next: note.canvas.next.filter((target) => !ids.has(target)) } })) };
          return {};
        });
      }
      if (op === 'restore') {
        return update(() => {
          snapshot = { ...snapshot, notes: patchCanvas([...structuredClone(params.notes as Note[]), ...snapshot.notes], params.changes as CanvasPatch[]) };
          return {};
        });
      }
      if (op === 'canvas') {
        return update(() => {
          snapshot = { ...snapshot, notes: patchCanvas(snapshot.notes, params.changes as CanvasPatch[]) };
          return {};
        });
      }
      if (op === 'importAsset') {
        return update(() => {
          const data = String(params.data ?? '');
          const id = crypto.randomUUID().replaceAll('-', '').padEnd(64, '0').slice(0, 64);
          const asset = { id, name: String(params.name ?? '첨부 파일'), mime: String(params.mime ?? 'application/octet-stream'), bytes: Math.floor(data.length * 0.75), usedBy: [], added: Math.floor(Date.now() / 1000) };
          snapshot = { ...snapshot, assets: [...snapshot.assets, asset] };
          assetData.set(id, { data, mime: asset.mime });
          return { asset };
        });
      }
      if (op === 'preference') return update(() => { snapshot = { ...snapshot, preferences: { ...(snapshot.preferences ?? {}), [String(params.key)]: params.value } }; return {}; });
      if (op === 'readAsset') return { ...(assetData.get(String(params.id)) ?? { data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4qkAAAAASUVORK5CYII=', mime: 'image/png' }) };
      if (op === 'deleteAsset') return update(() => { snapshot = { ...snapshot, assets: snapshot.assets.filter((asset) => asset.id !== params.id) }; return {}; });
      throw new Error(`지원하지 않는 mock 작업: ${op}`);
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async openNote(id) { window.dispatchEvent(new CustomEvent('memoivy:preview-window', { detail: { kind: 'note', id } })); },
    async openWindow(kind, id) { window.dispatchEvent(new CustomEvent('memoivy:preview-window', { detail: { kind, id } })); },
    async openExternal(url) { console.info('[mock] open external', url); },
    async importLegacy() { return null; },
    windowAction(action) {
      if (action === 'toggle-always-on-top') {
        windowState = { ...windowState, alwaysOnTop: !windowState.alwaysOnTop };
        publishWindowState();
        return;
      }
      if (action === 'maximize') {
        windowState = { ...windowState, maximized: !windowState.maximized };
        publishWindowState();
        return;
      }
      console.info('[mock] window action', action);
    },
    onFlush() { return () => undefined; },
    onWindowState(listener) {
      windowStateListeners.add(listener);
      listener({ ...windowState });
      return () => windowStateListeners.delete(listener);
    },
  };
  return bridge;
}
