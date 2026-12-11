/** 창을 다시 그리기 전에 저장할 초안. 편집기가 등록하고, 언어 변경처럼 창을 새로 불러올 때 먼저 저장한다. */
const savers = new Set<() => Promise<void>>();

export function beforeReload(save: () => Promise<void>): () => void {
  savers.add(save);
  return () => { savers.delete(save); };
}

/** 초안을 모두 저장한 뒤 창을 다시 불러온다. 저장이 하나라도 실패하면 다시 불러오지 않는다(오류는 호출자에게). */
export async function saveAndReload(reload: () => void = () => window.location.reload()): Promise<void> {
  await Promise.all([...savers].map((save) => save()));
  reload();
}
