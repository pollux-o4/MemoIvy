import { useSyncExternalStore } from 'react';
import type { DesktopBridge, WindowState } from './engine_contract';

type WindowStateSource = Pick<DesktopBridge, 'onWindowState'>;

const DEFAULT_WINDOW_STATE: WindowState = { maximized: false, rounded: true, alwaysOnTop: false };

/** 창 상태 저장소(Observer). 듣는 곳이 몇 개든 브리지는 한 번만 구독하고, 마지막 상태를 남겨 새로 그린 화면이 기본값으로 깜빡이지 않는다. */
export function createWindowStateStore(source: WindowStateSource, initial = DEFAULT_WINDOW_STATE) {
  const listeners = new Set<() => void>();
  let state = initial;
  let disconnect: (() => void) | undefined;
  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      disconnect ??= source.onWindowState((next) => {
        state = next;
        for (const notify of listeners) notify();
      });
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        disconnect?.();
        disconnect = undefined;
      };
    },
  };
}

const stores = new WeakMap<WindowStateSource, ReturnType<typeof createWindowStateStore>>();

function storeOf(source: WindowStateSource, initial?: WindowState) {
  let store = stores.get(source);
  if (!store) {
    store = createWindowStateStore(source, initial);
    stores.set(source, store);
  }
  return store;
}

/** 메인 프로세스가 알리는 창 상태(SSoT). initial은 첫 그리기 전에 받아 둔 상태로, 저장소를 처음 만들 때만 쓴다. */
export function useWindowState(bridge: WindowStateSource, initial?: WindowState): WindowState {
  const { subscribe, read } = storeOf(bridge, initial);
  return useSyncExternalStore(subscribe, read);
}
