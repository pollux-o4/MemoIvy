import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';

type SaveState = 'saving' | 'saved';
/** 입력·저장이 이만큼 멈춘 뒤에만 '저장됨'으로 바꾼다. 타이핑 중 자동저장마다 글자가 바뀌지 않게 한다. */
const SETTLE_MS = 1200;

/** GTK 저장 표시와 같은 두 상태. */
export function useSaveLabel(pending: boolean): string {
  const [state, setState] = useState<SaveState>(pending ? 'saving' : 'saved');
  const lastPendingAt = useRef(pending ? performance.now() : 0);
  if (pending) lastPendingAt.current = performance.now();
  useEffect(() => {
    if (pending) { setState('saving'); return; }
    const wait = Math.max(0, SETTLE_MS - (performance.now() - lastPendingAt.current));
    const timer = window.setTimeout(() => setState('saved'), wait);
    return () => window.clearTimeout(timer);
  }, [pending]);
  return state === 'saving' ? t('save.saving') : t('save.saved');
}
