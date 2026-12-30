import { useEffect, useEffectEvent } from 'react';

/**
 * Ctrl/⌘+W로 현재 창 닫기(KEY-001). 입력 칸이 키를 막아도 닫히도록 먼저 받는다.
 * 누르고 있는 동안의 반복은 무시해, 닫은 뒤 나타난 다음 창까지 연달아 닫히지 않는다.
 */
export function useCloseShortcut(close: () => void, enabled = true) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!enabled || event.isComposing || event.shiftKey || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'w') return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) close();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);
}
