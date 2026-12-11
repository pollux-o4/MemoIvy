import { expect, test, vi } from 'vitest';
import type { WindowState } from './engine_contract';
import { createWindowStateStore } from './useWindowState';

const maximized: WindowState = { maximized: true, rounded: true, alwaysOnTop: false };

function harness() {
  let emit: (state: WindowState) => void = () => {};
  const disconnect = vi.fn();
  const onWindowState = vi.fn((listener: (state: WindowState) => void) => { emit = listener; return disconnect; });
  return { store: createWindowStateStore({ onWindowState }), onWindowState, disconnect, emit: (state: WindowState) => emit(state) };
}

test('여러 화면이 들어도 브리지는 한 번만 구독하고 모두에게 알린다', () => {
  const { store, onWindowState, disconnect, emit } = harness();
  const first = vi.fn();
  const second = vi.fn();
  const leaveFirst = store.subscribe(first);
  const leaveSecond = store.subscribe(second);
  expect(onWindowState).toHaveBeenCalledOnce();
  emit(maximized);
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  leaveFirst();
  expect(disconnect).not.toHaveBeenCalled();
  leaveSecond();
  expect(disconnect).toHaveBeenCalledOnce();
});

test('모두 떠난 뒤 다시 들으면 마지막 상태에서 시작해 새로 구독한다', () => {
  const { store, onWindowState, emit } = harness();
  store.subscribe(vi.fn())();
  emit(maximized);
  store.subscribe(vi.fn());
  expect(store.read()).toEqual(maximized);
  expect(onWindowState).toHaveBeenCalledTimes(2);
});
