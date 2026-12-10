import { expect, test } from 'vitest';
import { cameraOf, panned, type Rect, type Viewport, viewOf } from '../motion';
import { fitAll, openingCamera, resizedCamera, viewToKeep } from './policy';

const size: Viewport = [1000, 700];
const small: Viewport = [360, 320];
const cards: Rect[] = [{ x: 3000, y: 0, w: 240, h: 156 }, { x: 5300, y: 2000, w: 240, h: 156 }];
const fitted = (viewport = size) => {
  const camera = fitAll(cards, viewport);
  if (!camera) throw new Error('카드가 있으면 맞출 수 있다');
  return camera;
};
/** 첫 카드 한가운데에서 화면 px만큼 떨어진 곳을 보는 100% 화면. */
const near = (dx: number, dy: number) => ({ x: 3120 + dx, y: 78 + dy, zoom: 1 });

test('열기: 기억이 없으면 전체를 맞추고, 카드가 없으면 움직이지 않는다', () => {
  expect(openingCamera(cards, size)).toEqual(fitted());
  expect(openingCamera([], size, near(0, 0))).toBeNull();
});

test.each([
  ['카드를 보던 화면은 잇는다', near(300, 200), true],
  ['카드 가장자리만 걸치면 전체를 맞춘다', near(0, 78 + 350 - 6), false],
  ['카드 사이 빈 곳이면 전체를 맞춘다', { x: 4200, y: 1000, zoom: 1 }, false],
  ['크게 확대해 카드가 화면보다 커도 잇는다', { ...near(80, 50), zoom: 16 }, true],
])('열기: %s', (_name, saved, resumed) => {
  expect(openingCamera(cards, size, saved)).toEqual(resumed ? cameraOf(saved, size) : fitted());
});

test('크기 변경: 전체 맞춤은 다시 맞추고, 옮긴 화면은 중심을 지킨다', () => {
  expect(resizedCamera(fitted(), cards, size, small)).toEqual(fitted(small));
  const moved = panned(fitted(), [40, 0]);
  const resized = resizedCamera(moved, cards, size, small);
  const [after, before] = [viewOf(resized, small), viewOf(moved, size)];
  for (const key of ['x', 'y', 'zoom'] as const) expect(after[key]).toBeCloseTo(before[key]);
});

test('기억: 전체 맞춤은 남기지 않고, 눈에 띄게 옮기면 남긴다', () => {
  expect(viewToKeep(panned(fitted(), [0.5, 0]), cards, size)).toBeNull();
  const moved = panned(fitted(), [2, 0]);
  expect(viewToKeep(moved, cards, size)).toEqual(viewOf(moved, size));
  expect(viewToKeep({ ...fitted(), zoom: fitted().zoom * 1.01 }, cards, size)).not.toBeNull();
});
