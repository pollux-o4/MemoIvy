import assert from 'node:assert/strict';
import { test } from 'vitest';
import { Coast, Spring, cameraOf, centeredOn, fitAll, fitting, openingCamera, pulseSample, sameCamera, viewOf, zoomAt } from './index';

test('critical spring advances monotonically and settles at its target', () => {
  const spring = new Spring(0, 1, 0.3, 1, 0.0005);
  let last = 0;
  for (let i = 0; i < 120; i += 1) {
    spring.advance(1 / 60);
    assert.ok(spring.value >= last && spring.value <= 1);
    last = spring.value;
  }
  assert.equal(spring.settled(), true);
  assert.equal(spring.value, 1);
});

test('fitting uses 72px padding, centers bounds and limits zoom', () => {
  const camera = fitting({ x: 5000, y: 5000, w: 240, h: 156 }, [1000, 700]);
  assert.equal(camera.zoom, 1);
  assert.deepEqual(camera, centeredOn({ x: 5000, y: 5000, w: 240, h: 156 }, [1000, 700], 1));
  const huge = fitting({ x: 0, y: 0, w: 20_000, h: 20_000 }, [1000, 700]);
  assert.equal(huge.zoom, 0.05);
});

test('opening a canvas fits every card, resumes a saved view, and stays put when empty', () => {
  const size: [number, number] = [1000, 700];
  const cards = [{ x: 3000, y: 0, w: 200, h: 100 }, { x: 5300, y: 2000, w: 100, h: 100 }];
  const fit = fitting({ x: 3000, y: 0, w: 2400, h: 2100 }, size);
  assert.equal(openingCamera([], size, { x: 0, y: 0, zoom: 1 }), null);
  assert.deepEqual(openingCamera(cards, size), fit);
  const saved = { x: 3100, y: 50, zoom: 1.5 };
  assert.deepEqual(openingCamera(cards, size, saved), cameraOf(saved, size));
  assert.deepEqual(openingCamera(cards, size, { x: 4200, y: 1000, zoom: 1 }), fit, '카드 사이 빈 곳은 전체 맞춤');
});

test('a view keeps its center when the window size changes', () => {
  const view = viewOf({ x: 100, y: 50, zoom: 0.5 }, [1000, 700]);
  assert.deepEqual(view, { x: 1100, y: 750, zoom: 0.5 });
  assert.deepEqual(viewOf(cameraOf(view, [400, 300]), [400, 300]), view);
});

test('sameCamera ignores differences below a pixel', () => {
  const fit = fitAll([{ x: 0, y: 0, w: 240, h: 156 }], [1000, 700]);
  assert.ok(fit);
  assert.equal(sameCamera(fit, { ...fit, x: fit.x + 0.5 }), true);
  assert.equal(sameCamera(fit, { ...fit, x: fit.x + 2 }), false);
  assert.equal(sameCamera(fit, { ...fit, zoom: fit.zoom * 1.01 }), false);
});

test('coast slows exponentially, stops below threshold, and caps starting speed', () => {
  assert.equal(Coast.start([119, 0]), null);
  let coast = Coast.start([2400, 0]);
  assert.ok(coast);
  const first = coast.advance(0.05);
  assert.ok(first.delta[0] > 0 && first.delta[0] < 60);
  coast = first.next;
  assert.ok(coast);
  let total = first.delta[0];
  for (let i = 0; i < 100 && coast; i += 1) {
    const step = coast.advance(0.05);
    assert.ok(step.delta[0] >= 0);
    total += step.delta[0];
    coast = step.next;
  }
  assert.equal(coast, null);
  assert.ok(total > first.delta[0]);
});

test('reduced motion pulse is static and zoomAt clamps while preserving anchor', () => {
  assert.deepEqual(pulseSample(0.2, false), { travel: 1, alpha: 1 });
  const camera = { x: 10, y: -5, zoom: 0.5 };
  const anchor: [number, number] = [100, 80];
  const before = [anchor[0] / camera.zoom + camera.x, anchor[1] / camera.zoom + camera.y];
  const zoomed = zoomAt(camera, anchor, 99);
  assert.equal(zoomed.zoom, 2);
  assert.ok(Math.abs((anchor[0] / zoomed.zoom + zoomed.x) - before[0]) < 1e-10);
  assert.ok(Math.abs((anchor[1] / zoomed.zoom + zoomed.y) - before[1]) < 1e-10);
  assert.equal(zoomAt(camera, anchor, 0).zoom, 0.05);
});
