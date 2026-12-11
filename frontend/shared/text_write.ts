import type { Snapshot } from './engine_contract';
import { t } from './i18n';

/** 본문 충돌의 사용자 문구(SSoT). 엔진 원문은 화면에 노출하지 않는다. */
export const TEXT_CONFLICT_MESSAGE = t('save.conflict');
const ENGINE_CONFLICT_MESSAGE = 'This note changed in another window.';

export const isConflict = (reason: unknown) => (reason as { code?: string } | null)?.code === 'CONFLICT';
export const userMessage = (message: string) => message === ENGINE_CONFLICT_MESSAGE ? TEXT_CONFLICT_MESSAGE : message;

/**
 * 낙관적 본문 쓰기의 재기준 규칙. 엔진은 메모 단위 revision으로 충돌을 판정해 위치·크기 같은 본문 외 변경도 충돌로 본다.
 * 최신 본문이 편집 출발점(origin)과 같으면 본문 충돌이 아니므로 최신 revision으로 다시 쓸 수 있다. O(메모 수).
 */
export function rebaseRevision(latest: Snapshot | undefined, noteId: string, origin: string): number | undefined {
  const remote = latest?.notes.find((item) => item.id === noteId);
  return latest && remote?.text === origin ? latest.revision : undefined;
}

/** 본문 외 변경(위치·색 등)이 재시도 사이에 끼어들 때 다시 기준을 맞추는 최대 횟수. 본문 충돌은 횟수와 무관하게 즉시 멈춘다. */
export const MAX_TEXT_REBASES = 3;

/**
 * 재기준 쓰기 루프(본문 충돌 판정은 rebaseRevision). write가 CONFLICT를 던지면 최신 스냅숏을 읽어
 * 본문이 origin 그대로일 때만 최신 revision으로 다시 쓴다. 왕복은 최대 1 + MAX_TEXT_REBASES회.
 */
export async function writeTextRebasing<R>(
  write: (baseRevision: number | undefined) => Promise<R>,
  readLatest: () => Promise<Snapshot | undefined>,
  noteId: string,
  origin: string,
  baseRevision: number | undefined,
): Promise<R> {
  for (let rebases = 0; ; rebases += 1) {
    try { return await write(baseRevision); }
    catch (reason) {
      if (!isConflict(reason) || rebases >= MAX_TEXT_REBASES) throw reason;
      // 엔진 충돌 응답에는 스냅숏이 없어 최신 상태를 받아 본문 변경 여부를 판단한다.
      const next = rebaseRevision(await readLatest(), noteId, origin);
      if (next === undefined) throw reason;
      baseRevision = next;
    }
  }
}
