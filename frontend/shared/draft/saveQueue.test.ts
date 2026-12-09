import { expect, test } from 'vitest';
import { createSaveQueue } from './saveQueue';

const deferred = () => { let resolve!: () => void; const promise = new Promise<void>((r) => { resolve = r; }); return { promise, resolve }; };

test('a second save waits for the one in flight instead of racing it with the same base', async () => {
  const order: string[] = [];
  const gate = deferred();
  const queue = createSaveQueue<string>(async (value) => { order.push(`start ${value}`); if (value === 'a') await gate.promise; order.push(`end ${value}`); }, '');
  const first = queue.save('a');
  const second = queue.save('ab');
  await Promise.resolve();
  expect(order).toEqual(['start a']); // 두 번째는 첫 저장이 끝나기 전에 출발하지 않는다
  gate.resolve();
  expect(await Promise.all([first, second])).toEqual([true, true]);
  expect(order).toEqual(['start a', 'end a', 'start ab', 'end ab']);
});

test('saving the value already committed does not write again (autosave then flush)', async () => {
  let writes = 0;
  const queue = createSaveQueue<string>(async () => { writes += 1; }, 'x');
  await queue.save('y');
  expect(await queue.save('y')).toBe(true);
  expect(await queue.save('x2')).toBe(true);
  expect(writes).toBe(2);
});

test('a failed write reports its own error and does not block later saves', async () => {
  let fail = true;
  const queue = createSaveQueue<string>(async () => { if (fail) throw new Error('conflict 409'); }, '');
  expect(await queue.save('a')).toBe(false);
  expect((queue.lastError() as Error).message).toBe('conflict 409');
  fail = false;
  expect(await queue.save('a')).toBe(true); // 실패한 값은 커밋되지 않아 다시 쓴다
  expect(queue.lastError()).toBeNull();
});

test('values queued behind a slow write collapse to the latest one (O(1) backlog)', async () => {
  const written: string[] = [];
  const gate = deferred();
  const queue = createSaveQueue<string>(async (value) => { written.push(value); if (value === 'a') await gate.promise; }, '');
  const saves = [queue.save('a'), queue.save('ab'), queue.save('abc'), queue.save('abcd')];
  gate.resolve();
  expect(await Promise.all(saves)).toEqual([true, true, true, true]);
  expect(written).toEqual(['a', 'abcd']);
});

test('an edit undone while a write is in flight is never written back (stale backlog cannot overwrite)', async () => {
  const written: string[] = [];
  const gate = deferred();
  const queue = createSaveQueue<string>(async (value) => { written.push(value); if (value === 'AB') await gate.promise; }, '');
  const saves = [queue.save('AB'), queue.save('ABC'), queue.save('AB')];
  gate.resolve();
  await Promise.all(saves);
  expect(written).toEqual(['AB']);
});
