'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWindowLayout, reachable } = require('./window_layout.cjs');

function withTempFile(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memoivy-layout-'));
  try {
    fn(path.join(dir, 'layout.json'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('Given changed로 배치를 저장했을 때 When 새 인스턴스를 만들면 Then 같은 자리·크기·고정 상태가 나온다', () => {
  withTempFile((file) => {
    const layout = createWindowLayout({ file });
    const bounds = { x: 100, y: 120, width: 320, height: 240 };
    layout.changed('note:a', { bounds, pinned: true });

    const reloaded = createWindowLayout({ file });
    assert.deepEqual(reloaded.get('note:a'), { bounds, pinned: true, open: true });
    assert.deepEqual(reloaded.pinnedOpenKeys(), ['note:a']);
  });
});

test('Given 고정된 열린 메모가 있을 때 When closed를 호출하면 Then 자리는 남고 pinnedOpenKeys에서 빠진다', () => {
  withTempFile((file) => {
    const layout = createWindowLayout({ file });
    const bounds = { x: 40, y: 60, width: 300, height: 200 };
    layout.changed('note:a', { bounds, pinned: true });
    layout.closed('note:a');

    const reloaded = createWindowLayout({ file });
    assert.deepEqual(reloaded.get('note:a'), { bounds, pinned: true, open: false });
    assert.deepEqual(reloaded.pinnedOpenKeys(), []);
  });
});

test('Given 여러 메모 배치가 저장돼 있을 때 When prune을 호출하면 Then 남은 메모만 둔다', () => {
  withTempFile((file) => {
    const layout = createWindowLayout({ file });
    const bounds = { x: 10, y: 20, width: 200, height: 150 };
    layout.changed('note:a', { bounds, pinned: true });
    layout.changed('note:b', { bounds, pinned: false });
    layout.prune(new Set(['note:b']));

    const reloaded = createWindowLayout({ file });
    assert.equal(reloaded.get('note:a'), undefined);
    assert.deepEqual(reloaded.get('note:b'), { bounds, pinned: false, open: true });
  });
});

test('Given 깨진 JSON이나 잘못된 bounds가 있을 때 When 로드하거나 changed를 호출하면 Then 무시한다', () => {
  withTempFile((file) => {
    fs.writeFileSync(file, '{broken json');
    const fromBroken = createWindowLayout({ file });
    assert.deepEqual(fromBroken.pinnedOpenKeys(), []);

    fs.writeFileSync(file, JSON.stringify({
      'note:bad': { bounds: { x: 0, y: 0, width: 0, height: 100 }, pinned: true, open: true },
      'note:ok': { bounds: { x: 5, y: 6, width: 100, height: 80 }, pinned: false, open: true },
    }));
    const fromPartial = createWindowLayout({ file });
    assert.equal(fromPartial.get('note:bad'), undefined);
    assert.deepEqual(fromPartial.get('note:ok'), { bounds: { x: 5, y: 6, width: 100, height: 80 }, pinned: false, open: true });

    fromPartial.changed('note:neg', { bounds: { x: 0, y: 0, width: -10, height: 100 }, pinned: true });
    assert.equal(fromPartial.get('note:neg'), undefined);
  });
});

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const overlap = (start, size, areaStart, areaSize) => Math.min(start + size, areaStart + areaSize) - Math.max(start, areaStart);

test('Given 고정 시드 난수로 만든 화면 1~3개와 창 500쌍일 때 When reachable을 호출하면 Then 항상 작업 영역과 겹치고 충분히 보이면 그대로다', () => {
  const rand = mulberry32(20261230);
  const int = (min, max) => min + Math.floor(rand() * (max - min + 1));

  for (let i = 0; i < 500; i += 1) {
    const displayCount = int(1, 3);
    const displays = Array.from({ length: displayCount }, (_, index) => ({
      workArea: { x: index * 1280 + int(-100, 100), y: int(-100, 100), width: int(400, 1920), height: int(300, 1080) },
    }));
    const bounds = { x: int(-2000, 5000), y: int(-1500, 2000), width: int(100, 1200), height: int(100, 900) };

    const result = reachable(bounds, displays);
    const titleVisible = displays.some(({ workArea: a }) => overlap(bounds.x, bounds.width, a.x, a.width) >= 64 && overlap(bounds.y, 48, a.y, a.height) >= 24);
    if (titleVisible) {
      assert.deepEqual(result, bounds);
    } else {
      const overlapsAny = displays.some(({ workArea: a }) => overlap(result.x, result.width, a.x, a.width) > 0 && overlap(result.y, result.height, a.y, a.height) > 0);
      assert.equal(overlapsAny, true, `case ${i} did not overlap any display`);
    }
  }
});
