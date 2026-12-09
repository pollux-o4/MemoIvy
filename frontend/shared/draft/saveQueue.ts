/**
 * 저장 직렬화(single-flight + latest-wins): 쓰기는 한 번에 하나만 보내고, 기다리는 값은 가장 최신 하나만 남긴다.
 * 자동 저장과 창 닫기·고정 전 강제 저장이 같은 기준 revision으로 겹쳐 보내 충돌하는 경합을 막는다.
 * 쓰기가 느려도 대기열은 한 칸이라 공간 O(1)이고, 밀린 중간 값(되돌린 입력 포함)이 나중에 디스크를 덮어쓰지 않는다.
 * 밀려난 저장의 Promise는 자신을 대신한 최신 쓰기의 결과로 끝난다. 마지막으로 커밋된 값과 같은 저장은 쓰지 않는다.
 */
export interface SaveQueue<T> {
  /** 진행 중 쓰기가 끝난 뒤 value(또는 그사이 들어온 더 최신 값)를 쓴다. 성공하거나 이미 커밋된 값이면 true. */
  save: (value: T) => Promise<boolean>;
  /** 마지막 저장 실패 사유(던져진 값 그대로). 성공하면 null. */
  lastError: () => unknown;
  /** 원격 변경 수용·되돌리기처럼 저장 없이 커밋 기준이 바뀌었을 때 맞춘다. */
  reset: (committed: T) => void;
}

export function createSaveQueue<T>(write: (value: T) => Promise<void>, committed: T): SaveQueue<T> {
  let error: unknown = null;
  let draining = false;
  let waiting: { value: T; settle: Array<(ok: boolean) => void> } | null = null;

  const writeOnce = async (value: T) => {
    if (Object.is(value, committed)) return true;
    try {
      await write(value);
      committed = value;
      error = null;
      return true;
    } catch (reason) {
      error = reason ?? new Error('Save failed');
      return false;
    }
  };
  const drain = async () => {
    draining = true;
    while (waiting) {
      const { value, settle } = waiting;
      waiting = null;
      const ok = await writeOnce(value);
      for (const resolve of settle) resolve(ok);
    }
    draining = false;
  };

  return {
    save: (value) => new Promise<boolean>((resolve) => {
      if (waiting) { waiting.value = value; waiting.settle.push(resolve); }
      else waiting = { value, settle: [resolve] };
      if (!draining) void drain();
    }),
    lastError: () => error,
    reset(value) { committed = value; error = null; },
  };
}
