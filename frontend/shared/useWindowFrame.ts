import { useEffect, useState } from 'react';
import type { DesktopBridge, WindowState } from './engine_contract';

const DEFAULT_WINDOW_STATE: WindowState = { maximized: false, rounded: true, alwaysOnTop: false };

/** 메인 프로세스가 알리는 창 상태(SSoT)를 구독한다. */
export function useWindowState(bridge: Pick<DesktopBridge, 'onWindowState'>): WindowState {
  const [state, setState] = useState<WindowState>(DEFAULT_WINDOW_STATE);
  useEffect(() => bridge.onWindowState(setState), [bridge]);
  return state;
}

/** GTK .memoivy-window 상태: 비활성(backdrop)이면 제목을 흐리게, 최대화면 모서리·그림자를 없앤다. 창 상태는 메인 프로세스가 알린다. */
export function useWindowFrame(bridge: Pick<DesktopBridge, 'onWindowState'>): string {
  const [focused, setFocused] = useState(() => typeof document === 'undefined' || document.hasFocus());
  const state = useWindowState(bridge);
  useEffect(() => {
    const focus = () => setFocused(true);
    const blur = () => setFocused(false);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('focus', focus); window.removeEventListener('blur', blur); };
  }, []);
  return windowFrameClass(focused, state);
}

/** 창 상태 → 프레임 클래스. 둥근 창이 최대화되지 않았을 때만 그림자 여백을 직접 그린다(is-floating-frame). */
export function windowFrameClass(focused: boolean, { maximized, rounded }: Pick<WindowState, 'maximized' | 'rounded'>): string {
  const floating = rounded && !maximized;
  return `${focused ? '' : ' is-backdrop'}${maximized ? ' is-maximized' : ''}${rounded ? '' : ' is-square-frame'}${floating ? ' is-floating-frame' : ''}`;
}
