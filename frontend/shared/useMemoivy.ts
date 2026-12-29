import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DesktopBridge, EngineEvent, EngineResult, Note, Snapshot } from './engine_contract';
import { createMockBridge } from './mock_bridge';
import { withEngineErrors } from './desktop_errors';
import { userMessage, writeTextRebasing } from './text_write';
import { t } from './i18n';

type RequestQueue = { bridge: DesktopBridge; pending: Promise<unknown>; writes: number };
const WRITE_OPS = new Set(['create', 'update', 'delete', 'canvas', 'restore', 'importAsset', 'deleteAsset', 'preference']);

/** opening은 첫 그리기 전에 받아 둔 스냅숏이다. 있으면 불러오는 중 상태를 거치지 않는다(PERF-003). */
export function useMemoivy(injectedBridge?: DesktopBridge, opening: Snapshot | null = null) {
  const bridge = useMemo(() => injectedBridge ?? (window.memoivy ? withEngineErrors(window.memoivy) : createMockBridge()), [injectedBridge]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(opening);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const snapshotRef = useRef<Snapshot | null>(opening);
  const acceptSnapshot = useCallback((next: Snapshot) => {
    // 저장마다 응답과 방송이 같은 리비전을 두 번 보낸다. 내용이 같으므로 한 번만 그린다.
    if (next.revision <= (snapshotRef.current?.revision ?? -1)) return;
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);
  const queue = useRef<RequestQueue | null>(null);
  const source = useRef(bridge);
  if (queue.current?.bridge !== bridge) queue.current = { bridge, pending: Promise.resolve(), writes: 0 };

  useEffect(() => {
    let alive = true;
    const subscribedQueue = queue.current;
    if (source.current !== bridge) {
      source.current = bridge;
      snapshotRef.current = null;
      setSnapshot(null);
    }
    const unsubscribe = bridge.subscribe((event: EngineEvent) => {
      if (!alive) return;
      if (event.snapshot) acceptSnapshot(event.snapshot);
      if (event.error) setError(event.error.message);
    });
    // 첫 스냅숏이 있어도 다시 묻는다: 받은 때와 구독을 시작한 때 사이의 변경을 메운다.
    // shortcut: 창마다 스냅숏을 두 번 받는다, 메모 수천 개에서 창 열기가 느려지면 preload가 그 사이 이벤트를 보관하게 바꾼다.
    bridge.request('snapshot').then((result) => { if (alive && result.snapshot) acceptSnapshot(result.snapshot); }).catch((reason: unknown) => { if (alive) setError(messageOf(reason)); });
    if (subscribedQueue?.bridge === bridge && subscribedQueue.writes === 0) setSaving(false);
    return () => {
      alive = false;
      unsubscribe();
      if (queue.current === subscribedQueue) queue.current = { bridge, pending: Promise.resolve(), writes: 0 };
    };
  }, [acceptSnapshot, bridge]);

  const enqueue = useCallback((op: string, prepare: (current: Snapshot | null) => Record<string, unknown> | undefined) => {
    const activeQueue = queue.current;
    if (!activeQueue || activeQueue.bridge !== bridge) throw new Error('Memoivy bridge changed before the request was queued.');
    const write = WRITE_OPS.has(op);
    const task = async (): Promise<EngineResult> => {
      const current = snapshotRef.current;
      try {
        if (queue.current !== activeQueue) {
          if (write) throw new Error(t('save.windowChanged'));
          return {};
        }
        const params = prepare(current);
        if (!params) return {};
        const { baseRevision: explicitBase, ...operationParams } = params;
        const result = await bridge.request(op, { ...operationParams, ...(write && current ? { baseRevision: explicitBase ?? current.revision } : {}) });
        if (queue.current === activeQueue && result.snapshot) acceptSnapshot(result.snapshot);
        if (queue.current === activeQueue && write) setError(null);
        return result;
      } catch (reason) {
        const conflict = reason as { snapshot?: Snapshot; message?: string };
        if (queue.current === activeQueue && conflict.snapshot) acceptSnapshot(conflict.snapshot);
        if (queue.current === activeQueue) setError(messageOf(reason));
        throw reason;
      } finally {
        if (write) {
          activeQueue.writes -= 1;
          if (queue.current === activeQueue) setSaving(activeQueue.writes > 0);
        }
      }
    };
    if (write) { activeQueue.writes += 1; setSaving(true); }
    const pending = activeQueue.pending.then(task, task);
    activeQueue.pending = pending.then(() => undefined, () => undefined);
    return pending;
  }, [acceptSnapshot, bridge]);

  const request = useCallback((op: string, params: Record<string, unknown> = {}) => enqueue(op, () => params), [enqueue]);
  const editNoteText = useCallback((id: string, apply: (currentText: string) => string | undefined) => enqueue('update', (current) => {
    const note = current?.notes.find((item) => item.id === id);
    if (!note) throw new Error(t('note.notFound'));
    const text = apply(note.text);
    if (text === undefined) throw new Error(t('task.changed'));
    return text === note.text ? undefined : { id, text };
  }), [enqueue]);

  const createNote = useCallback(async (options: { text?: string; color?: string; project?: boolean; parent?: string | null } = {}) => {
    const result = await request('create', options);
    return result.note;
  }, [request]);
  const updateNote = useCallback(async (note: Note, text?: string, canvas?: Partial<Note['canvas']>, color?: string, baseRevision?: number) => {
    return request('update', { id: note.id, ...(text !== undefined ? { text } : {}), ...(canvas ? { canvas } : {}), ...(color ? { color } : {}), ...(baseRevision !== undefined ? { baseRevision } : {}) });
  }, [request]);
  /** 본문을 낙관적으로 쓴다. origin은 이 편집이 출발한 본문이다. 재기준 규칙은 text_write(SSoT). */
  const saveText = useCallback((note: Note, text: string, baseRevision: number | undefined, origin: string) =>
    writeTextRebasing((base) => updateNote(note, text, undefined, undefined, base), async () => (await request('snapshot')).snapshot, note.id, origin, baseRevision),
  [updateNote, request]);
  const mutateCanvas = useCallback(async (changes: Array<{ id: string; canvas: Partial<Note['canvas']> }>) => {
    if (!changes.length) return;
    return request('canvas', { changes });
  }, [request]);
  const removeNote = useCallback(async (id: string) => request('delete', { id }), [request]);
  /** 여러 장을 한 트랜잭션으로 지운다: 전부 지워지거나 하나도 안 지워진다. */
  const removeNotes = useCallback(async (ids: readonly string[]) => request('delete', { ids }), [request]);
  const restoreNotes = useCallback(async (notes: Note[], changes: Array<{ id: string; canvas: Partial<Note['canvas']> }>) => request('restore', { notes, changes }), [request]);

  return { bridge, snapshot, notes: snapshot?.notes ?? [], assets: snapshot?.assets ?? [], error, saving, request, editNoteText, createNote, updateNote, saveText, mutateCanvas, removeNote, removeNotes, restoreNotes };
}

export type MemoStore = ReturnType<typeof useMemoivy>;
function messageOf(reason: unknown): string {
  return userMessage(reason instanceof Error ? reason.message : String(reason));
}

