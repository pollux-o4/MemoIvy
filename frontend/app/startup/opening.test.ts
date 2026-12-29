import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Opening, Snapshot } from '../../shared/engine_contract';
import { prepareOpening } from './opening';

vi.mock('../../shared/appearance', () => ({ applyAppearance: vi.fn(), readAppearance: () => ({}) }));

const snapshot = { revision: 1, notes: [], preferences: {} } as unknown as Snapshot;
const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => { setTimeout(() => resolve(value), ms); });
const bridgeWith = (opening: Promise<Opening>) => ({ opening: () => opening });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('PERF-003 · 데이터가 제때 오면 첫 그리기부터 내용이 있다', async () => {
  const opening = prepareOpening(bridgeWith(after(149, { snapshot })), Promise.resolve());
  await vi.advanceTimersByTimeAsync(149);
  expect(await opening).toEqual({ snapshot });
  expect(vi.getTimerCount()).toBe(0);
});

test('PERF-003 · 데이터가 늦거나 실패하면 기다리지 않고 창 틀부터 그린다', async () => {
  const late = prepareOpening(bridgeWith(after(5_000, { snapshot })), Promise.resolve());
  await vi.advanceTimersByTimeAsync(150);
  expect(await late).toEqual({});
  expect(await prepareOpening(bridgeWith(Promise.reject(new Error('engine down'))), Promise.resolve())).toEqual({});
});
