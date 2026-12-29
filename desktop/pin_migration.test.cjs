'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHostPinning } = require('./pin_migration.cjs');

const ID = '49fcbca1-94f1-48bb-8f1d-8a2261d50bb4';
const KEY = `note:${ID}`;

function harness({ openFails = false, detachFails = false, quitting = false, localBounds = { x: 240, y: 120, width: 380, height: 420 }, hostBounds = { x: 640, y: 180, width: 500, height: 600 } } = {}) {
  const log = [];
  const entries = new Map();
  let release;
  const shown = new Promise((resolve) => { release = resolve; });
  const windows = {
    flushRenderer: async (win) => log.push(['flush', win.name]),
    boundsOf: () => localBounds,
    adopt: (key, win) => { entries.set(key, win); log.push(['adopt', key]); },
    entry: (key) => entries.get(key),
    forget: (key) => { if (entries.get(key)?.isRemote) entries.delete(key); },
    createWindow: (kind, id, options) => { const win = { name: 'local', kind, id, options }; entries.set(`note:${id}`, win); log.push(['create', kind, options?.bounds]); return win; },
    whenShown: async () => { log.push(['shown']); await shown; },
    closeWithoutFlush: (win) => log.push(['close', win.name]),
    broadcastError: (code) => log.push(['error', code]),
    isQuitting: () => quitting,
    hide: (win) => log.push(['hide', win.name]),
  };
  const remote = { isRemote: true, name: 'remote' };
  const host = {
    open: async (kind, _id, _key, bounds) => { if (openFails) throw new Error('spawn failed'); log.push(['host.open', kind, bounds]); return remote; },
    detach: async (key) => { if (detachFails) throw new Error('timeout'); log.push(['host.flush', key]); return { bounds: hostBounds }; },
    release: (key) => log.push(['host.release', key]),
    hide: (key) => log.push(['host.hide', key]),
  };
  return { pinning: createHostPinning({ windows, host }), windows, log, entries, remote, release };
}

test('고정: 초안 저장 → 원래 위치·크기로 호스트 창 표시 → 원격 등록 → 원래 창 닫기 순서', async () => {
  const h = harness();
  const local = { name: 'local' };
  assert.equal(await h.pinning.toggle(local, KEY), true);
  assert.deepEqual(h.log, [['flush', 'local'], ['host.open', 'note', { x: 240, y: 120, width: 380, height: 420 }], ['adopt', KEY], ['close', 'local']]);
  assert.equal(h.entries.get(KEY), h.remote);
});

test('고정 해제: 호스트 초안 저장 → 같은 위치·크기로 주 창 표시 → 호스트 창 닫기', async () => {
  const h = harness();
  h.entries.set(KEY, h.remote);
  h.release();
  assert.equal(await h.pinning.toggle(h.remote, KEY), false);
  assert.deepEqual(h.log, [['host.flush', KEY], ['create', 'note', { x: 640, y: 180, width: 500, height: 600 }], ['shown'], ['host.hide', KEY], ['host.release', KEY]]);
  assert.equal(h.entries.get(KEY).name, 'local');
});

test('Given Wayland 창(0,0) When 해제 후 다시 고정 Then 이전 고정 위치(x,y)와 현재 크기를 복원한다', async () => {
  const h = harness({ localBounds: { x: 0, y: 0, width: 410, height: 460 }, hostBounds: { x: 640, y: 180, width: 500, height: 600 } });
  h.entries.set(KEY, h.remote);
  h.release();
  await h.pinning.toggle(h.remote, KEY);
  h.log.length = 0;
  await h.pinning.toggle({ name: 'local' }, KEY);
  assert.deepEqual(h.log[1], ['host.open', 'note', { x: 640, y: 180, width: 410, height: 460 }]);
});

test('이동 중인 창의 거듭된 토글은 무시한다', async () => {
  const h = harness();
  h.entries.set(KEY, h.remote);
  const first = h.pinning.toggle(h.remote, KEY);
  assert.equal(h.pinning.isMoving(KEY), true);
  assert.equal(await h.pinning.toggle(h.remote, KEY), true);
  h.release();
  await first;
  assert.equal(h.log.filter(([step]) => step === 'host.flush').length, 1);
  assert.equal(h.pinning.isMoving(KEY), false);
});

test('호스트를 띄우지 못하면 원래 창을 그대로 두고 오류를 알린다', async () => {
  const h = harness({ openFails: true });
  assert.equal(await h.pinning.toggle({ name: 'local' }, KEY), false);
  assert.deepEqual(h.log, [['flush', 'local'], ['error', 'PIN_FAILED']]);
});

test('호스트를 잃으면 창을 고정 해제 상태로 다시 연다', () => {
  const h = harness();
  h.entries.set(KEY, h.remote);
  h.pinning.recover([KEY]);
  assert.deepEqual(h.log, [['create', 'note', undefined], ['error', 'PIN_HOST_EXITED']]);
});

// 계약: 호스트 창이 뜨는 동안 원래 창이 닫히면 방금 연 호스트 창을 닫고 등록하지 않는다(닫은·삭제한 메모 부활 방지).
test('고정 이동 중 원래 창이 닫히면 호스트 창을 버린다', async () => {
  const h = harness();
  const local = { name: 'local', destroyed: false, isDestroyed() { return this.destroyed; } };
  h.windows.flushRenderer = async () => { local.destroyed = true; };
  assert.equal(await h.pinning.toggle(local, KEY), false);
  assert.equal(h.entries.has(KEY), false);
  assert.deepEqual(h.log.filter(([s]) => s.startsWith('host')), [['host.open', 'note', { x: 240, y: 120, width: 380, height: 420 }], ['host.release', KEY]]);
});

// 계약: 고정 해제가 실패하면 호스트 창을 그대로 두고 등록을 유지하며 오류를 알린다.
test('고정 해제 실패는 원격 창을 유지하고 오류를 알린다', async () => {
  const h = harness({ detachFails: true });
  h.entries.set(KEY, h.remote);
  assert.equal(await h.pinning.toggle(h.remote, KEY), true);
  assert.equal(h.entries.get(KEY), h.remote);
  assert.deepEqual(h.log, [['error', 'UNPIN_FAILED']]);
});

// 계약: 새 주 창이 표시되지 못하면 원격 창 등록을 되돌린다.
test('되돌린 주 창이 표시되지 못하면 원격 창으로 되돌린다', async () => {
  const h = harness();
  h.entries.set(KEY, h.remote);
  h.windows.whenShown = async () => { throw new Error('closed'); };
  assert.equal(await h.pinning.toggle(h.remote, KEY), true);
  assert.equal(h.entries.get(KEY), h.remote);
  assert.equal(h.log.some(([s]) => s === 'host.release'), false);
});

// 계약: 앱 종료 중에는 호스트를 잃어도 창을 다시 열지 않는다.
test('종료 중 호스트 상실은 창을 다시 열지 않는다', () => {
  const h = harness({ quitting: true });
  h.pinning.recover([KEY]);
  assert.deepEqual(h.log, []);
});
