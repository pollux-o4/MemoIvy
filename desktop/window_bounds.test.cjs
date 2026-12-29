'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boundsOf, hasKnownPosition, mergeMigrationBounds, boundsToWindowOptions } = require('./window_bounds.cjs');

test('boundsOf는 getBounds를 우선하고 없으면 getSize로 물러난다', () => {
  assert.deepEqual(boundsOf({ getBounds: () => ({ x: 120, y: 80, width: 380, height: 420 }) }), { x: 120, y: 80, width: 380, height: 420 });
  assert.deepEqual(boundsOf({ getSize: () => [380, 420] }), { width: 380, height: 420 });
});

test('hasKnownPosition은 Wayland (0,0)과 비유한 좌표를 거르고 음수 멀티모니터 좌표는 허용한다', () => {
  assert.equal(hasKnownPosition({ x: 0, y: 0, width: 380, height: 420 }), false);
  assert.equal(hasKnownPosition({ width: 380, height: 420 }), false);
  assert.equal(hasKnownPosition({ x: Number.NaN, y: 10, width: 380, height: 420 }), false);
  assert.equal(hasKnownPosition({ x: 240, y: 120, width: 380, height: 420 }), true);
  assert.equal(hasKnownPosition({ x: -800, y: 100, width: 380, height: 420 }), true);
});

test('mergeMigrationBounds는 Wayland (0,0)일 때 이전 고정 위치(x, y)와 현재 크기(width, height)를 합친다', () => {
  const remembered = { x: 640, y: 180, width: 380, height: 420 };
  assert.deepEqual(
    mergeMigrationBounds({ x: 0, y: 0, width: 500, height: 600 }, remembered),
    { x: 640, y: 180, width: 500, height: 600 },
  );
  assert.deepEqual(
    mergeMigrationBounds({ x: 100, y: 200, width: 500, height: 600 }, remembered),
    { x: 100, y: 200, width: 500, height: 600 },
  );
});

test('불변량: boundsToWindowOptions는 임의 입력에서도 최소 크기를 보장하고 유효 좌표만 포함한다', () => {
  const minSize = { minWidth: 320, minHeight: 240 };
  const cases = [
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 150.6, y: 200.4, width: 400, height: 500 },
    { x: -300, y: 50, width: 200, height: 600 },
    { width: 380, height: 420 },
  ];
  for (const bounds of cases) {
    const out = boundsToWindowOptions(bounds, minSize);
    assert.ok(out.width >= minSize.minWidth);
    assert.ok(out.height >= minSize.minHeight);
    assert.equal('x' in out, hasKnownPosition(bounds));
    assert.equal('y' in out, hasKnownPosition(bounds));
  }
});
