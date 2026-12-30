import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createAutosave, LIVE_SAVE } from '../../shared/draft/autosave';
import { createSaveQueue } from '../../shared/draft/saveQueue';
import type { Note } from '../../shared/engine_contract';
import { isConflict, TEXT_CONFLICT_MESSAGE } from '../../shared/text_write';
import type { MemoStore } from '../../shared/useMemoivy';
import { t } from '../../shared/i18n';
import { beforeReload } from '../../shared/reload';

// shortcut: 기준 revision·출발 본문 추적이 shared/draft/useDraft와 겹친다. 편집기 IME·충돌 선택 UI가 useDraft로 옮겨질 때 통합한다.
export function useNoteDraft(store: MemoStore, note: Note | undefined) {
  const [draft, setDraft] = useState(note?.text ?? '');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const composing = useRef(false);
  const latest = useRef(draft);
  const baseRevision = useRef<number | undefined>(undefined);
  // 초안이 출발한 본문. 충돌 시 원격 본문이 이와 같으면 캔버스 위치 등 본문 외 변경이므로 자동으로 이어 저장한다.
  const baseText = useRef(note?.text ?? '');
  const saveRef = useRef<(value: string) => Promise<boolean>>(async () => true);
  // 저장 시점 규칙은 인스펙터와 공유한다.
  const autosave = useMemo(() => createAutosave<string>(LIVE_SAVE, (value) => void saveRef.current(value)), []);
  latest.current = draft;
  // 저장은 한 줄로 세운다: 자동 저장과 강제 저장(닫기·고정 이동)이 같은 기준 revision으로 겹쳐 충돌하지 않게 한다.
  // 쓰기 함수는 ref로 최신 메모·저장소를 읽어, 앞 저장이 갱신한 기준 revision을 다음 저장이 이어받는다.
  const target = useRef({ note, store });
  target.current = { note, store };
  // biome-ignore lint/correctness/useExhaustiveDependencies: 큐는 메모마다 하나다. 커밋 기준은 아래 동기화 효과가 맞춘다.
  const queue = useMemo(() => createSaveQueue<string>(async (value) => {
    const { note: current, store: currentStore } = target.current;
    if (!current) return;
    const sentBase = baseRevision.current ?? currentStore.snapshot?.revision;
    const result = await currentStore.saveText(current, value, sentBase, baseText.current);
    baseText.current = value;
    baseRevision.current = result.snapshot?.revision ?? currentStore.snapshot?.revision ?? sentBase;
  }, note?.text ?? ''), [note?.id]);

  // 저장 완료를 화면에 반영하는 순간에 맞춘다. useEffect로 미루면 그 사이 이어 친 글자를 저장된 본문으로 되돌린다.
  useLayoutEffect(() => {
    if (note && !dirty) { setDraft(note.text); baseText.current = note.text; baseRevision.current = store.snapshot?.revision; queue.reset(note.text); }
  }, [note?.text, note, dirty, store.snapshot?.revision, queue]);

  const save = useCallback(async (value = latest.current) => {
    if (composing.current) { autosave.schedule(value); return false; }
    if (!note) return true;
    autosave.cancel();
    if (await queue.save(value)) {
      setDirty(latest.current !== value);
      setError(null);
      setConflict(false);
      return true;
    }
    const reason = queue.lastError();
    const conflict = isConflict(reason);
    setDirty(true);
    setConflict(conflict);
    setError(conflict ? TEXT_CONFLICT_MESSAGE : reason instanceof Error ? reason.message : String(reason));
    return false;
  }, [note, autosave, queue]);
  saveRef.current = save;

  const change = useCallback((value: string) => {
    setDraft(value);
    setDirty(true);
    setError(null);
    latest.current = value;
    autosave.schedule(value);
  }, [autosave]);

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // 화면을 떠날 때만 마지막 초안을 큐로 저장한다(편집기는 메모마다 다시 마운트된다: App의 key). 저장 성공(dirty 해제)마다 실행되면 큐 밖에서 낡은 기준으로 다시 써 오탐 충돌을 낸다.
  useEffect(() => () => {
    if (!dirtyRef.current) return;
    autosave.cancel();
    void queue.save(latest.current);
  }, [queue, autosave]);

  useEffect(() => {
    const flush = async () => {
      while (composing.current) await new Promise((resolve) => window.setTimeout(resolve, 25));
      if (!dirty || await save()) return;
      // 실패 사유는 큐가 들고 있다(렌더 클로저의 error 상태는 이 시점에 아직 갱신 전일 수 있다).
      const reason = queue.lastError();
      throw reason instanceof Error ? reason : new Error(t('save.failedPlain'));
    };
    // 종료할 때(주 프로세스)와 언어를 바꿔 창을 다시 그릴 때(UI-003) 같은 저장을 거친다.
    const stopFlush = store.bridge.onFlush(flush);
    const stopReload = beforeReload(flush);
    return () => { stopFlush(); stopReload(); };
  }, [store.bridge, dirty, save, queue]);

  const updateComposing = useCallback((value: boolean) => {
    composing.current = value;
    if (!value && dirty) void save();
  }, [dirty, save]);

  const overwriteDraft = useCallback(async () => {
    baseRevision.current = store.snapshot?.revision;
    if (note) baseText.current = note.text;
    setConflict(false);
    await save(latest.current);
  }, [save, store.snapshot?.revision, note]);

  const useRemoteVersion = useCallback(() => {
    if (!note) return;
    setDraft(note.text);
    latest.current = note.text;
    baseText.current = note.text;
    queue.reset(note.text);
    baseRevision.current = store.snapshot?.revision;
    setDirty(false);
    setConflict(false);
    setError(null);
  }, [note, store.snapshot?.revision, queue]);

  return { draft, change, dirty, error, setError, conflict, composing, save, updateComposing, overwriteDraft, useRemoteVersion, latest };
}
