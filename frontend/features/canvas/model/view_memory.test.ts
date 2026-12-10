import { expect, test } from 'vitest';
import { ViewMemory } from './view_memory';

function fakeStorage(initial?: string) {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
}
const view = { x: 10, y: 20, zoom: 0.5 };

test('최상위와 프로젝트의 화면을 따로 기억하고 다시 열어도 남는다', () => {
  const storage = fakeStorage();
  const memory = new ViewMemory(() => storage);
  memory.put(null, view);
  memory.put('project', { ...view, zoom: 2 });
  const reopened = new ViewMemory(() => storage);
  expect(reopened.get(null)).toEqual(view);
  expect(reopened.get('project')?.zoom).toBe(2);
});

test('잊은 화면과 지워진 프로젝트의 화면은 남지 않는다', () => {
  const storage = fakeStorage();
  const memory = new ViewMemory(() => storage);
  for (const scope of [null, 'kept', 'deleted']) memory.put(scope, view);
  memory.keepOnly(['kept']);
  memory.forget('kept');
  const reopened = new ViewMemory(() => storage);
  expect([null, 'kept', 'deleted'].map((scope) => reopened.get(scope))).toEqual([view, undefined, undefined]);
});

test('깨진 값은 버리고 성한 값만 읽는다', () => {
  expect(new ViewMemory(() => fakeStorage('{oops')).get(null)).toBeUndefined();
  const mixed = JSON.stringify({ '': { ...view, zoom: 0 }, a: { ...view, x: 'left' }, b: null, c: view });
  const memory = new ViewMemory(() => fakeStorage(mixed));
  expect([null, 'a', 'b', 'c'].map((scope) => memory.get(scope))).toEqual([undefined, undefined, undefined, view]);
});

test('저장소를 쓸 수 없으면 이번 실행 동안만 기억한다', () => {
  const memory = new ViewMemory(() => { throw new Error('blocked'); });
  memory.put(null, view);
  expect(memory.get(null)).toEqual(view);
});
