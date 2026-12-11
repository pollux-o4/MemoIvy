import { useEffect, useEffectEvent, useRef } from 'react';

/**
 * 저장된 상태에서 출발해야 하는 동작을 저장 중에도 받아 둔다. 저장이 끝나면 최신 화면 상태로 실행하고, 기다리는 동작은 마지막 하나만 남긴다.
 */
export function useAfterSave<Action>(saving: boolean, perform: (action: Action) => void): (action: Action) => void {
  const waiting = useRef<{ action: Action } | null>(null);
  const runWaiting = useEffectEvent(() => {
    const next = waiting.current;
    waiting.current = null;
    if (next) perform(next.action);
  });
  useEffect(() => { if (!saving) runWaiting(); }, [saving]);
  return (action) => { if (saving) waiting.current = { action }; else perform(action); };
}
