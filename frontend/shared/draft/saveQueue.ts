/**
 * 저장 직렬화(single-flight 큐): 비동기 저장을 한 줄로 세워 앞 저장이 끝난 뒤에 다음 저장을 보낸다.
 * 자동 저장과 창 닫기·고정 전 강제 저장이 같은 기준 revision으로 겹쳐 보내 충돌하는 경합을 막는다.
 * 마지막으로 커밋된 값과 같은 저장은 쓰지 않는다. 상태는 꼬리 Promise·커밋 값·마지막 오류 세 개뿐이다.
 */
export interface SaveQueue<T> {
  /** 앞선 저장이 끝난 뒤 value를 쓴다. 성공하거나 이미 커밋된 값이면 true. */
  save: (value: T) => Promise<boolean>;
  /** 마지막 저장 실패 사유(던져진 값 그대로). 성공하면 null. */
  lastError: () => unknown;
  /** 원격 변경 수용·되돌리기처럼 저장 없이 커밋 기준이 바뀌었을 때 맞춘다. */
  reset: (committed: T) => void;
}

export function createSaveQueue<T>(write: (value: T) => Promise<void>, committed: T): SaveQueue<T> {
  let tail: Promise<unknown> = Promise.resolve();
  let error: unknown = null;
  const run = async (value: T) => {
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
  return {
    save(value) {
      const next = tail.then(() => run(value));
      tail = next;
      return next;
    },
    lastError: () => error,
    reset(value) { committed = value; error = null; },
  };
}
