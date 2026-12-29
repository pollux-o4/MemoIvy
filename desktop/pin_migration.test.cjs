'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHostPinning } = require('./pin_migration.cjs');

const ID = '49fcbca1-94f1-48bb-8f1d-8a2261d50bb4';
const KEY = `note:${ID}`;
const SIZE = { width: 380, height: 420 };
const ANCHOR = { origin: { x: 240, y: 120 } };

function fakeWindow(name = 'local') {
  return { name, destroyed: false, isDestroyed() { return this.destroyed; } };
}

function harness(options = {}) {
  const { openFails = false, quitting = false, size = SIZE } = options;
  const anchor = 'anchor' in options ? options.anchor : ANCHOR;
  const log = [];
  const entries = new Map();
  const windows = {
    previewPinned: () => log.push(['preview']),
    flushRenderer: async (win) => log.push(['flush', win.name]),
    shapeOf: () => ({ size, maximized: false }),
    adopt: (key, win) => { entries.set(key, win); log.push(['adopt', key]); },
    forget: (key) => { entries.delete(key); log.push(['forget', key]); },
    createWindow: (kind, id) => { const win = fakeWindow(); entries.set(`${kind}:${id}`, win); log.push(['create', kind, id]); return win; },
    closeWithoutFlush: (win) => log.push(['close', win.name]),
    broadcastError: (code) => log.push(['error', code]),
    isQuitting: () => quitting,
  };
  const remote = { isRemote: true, name: 'remote' };
  const host = {
    open: async (kind, _id, _key, placement) => {
      if (openFails) throw new Error('spawn failed');
      log.push(['host.open', kind, placement]);
      return remote;
    },
    release: (key) => log.push(['host.release', key]),
  };
  const locate = async () => anchor;
  return { pinning: createHostPinning({ windows, host, locate }), windows, host, log, entries, remote };
}

test('Given 주 프로세스 창과 위치 기준점 When 고정 Then 초안 저장·호스트 창 표시·초안 재저장·등록·원래 창 닫기 순서로 anchor와 size를 전달한다', async () => {
  const h = harness();
  const local = fakeWindow();
  assert.equal(await h.pinning.toggle(local, KEY), true);
  assert.deepEqual(h.log, [
    ['preview'],
    ['flush', 'local'],
    ['host.open', 'note', { size: SIZE, maximized: false, anchor: ANCHOR }],
    ['flush', 'local'],
    ['adopt', KEY],
    ['close', 'local'],
  ]);
  assert.equal(h.entries.get(KEY), h.remote);
});

test('Given 위치 기준점을 못 구함(undefined) When 고정 Then undefined anchor를 전달하며 고정을 진행한다', async () => {
  const h = harness({ anchor: undefined });
  const local = fakeWindow();
  assert.equal(await h.pinning.toggle(local, KEY), true);
  assert.deepEqual(h.log[2], ['host.open', 'note', { size: SIZE, maximized: false, anchor: undefined }]);
  assert.equal(h.entries.get(KEY), h.remote);
});

test('Given 이미 이동 중인 창 When 거듭 토글 Then 두 번째 토글은 무시한다', async () => {
  const h = harness();
  let finishOpen;
  h.host.open = async (kind, _id, _key, placement) => {
    h.log.push(['host.open', kind, placement]);
    await new Promise((resolve) => { finishOpen = resolve; });
    return h.remote;
  };
  const local = fakeWindow();
  const first = h.pinning.toggle(local, KEY);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await h.pinning.toggle(local, KEY), false);
  finishOpen();
  assert.equal(await first, true);
  assert.equal(h.log.filter(([step]) => step === 'host.open').length, 1);
});

test('Given 호스트 창이 열린 뒤 When 마지막 초안 저장 중 원래 창이 닫힘 Then 호스트 창을 release하고 등록하지 않는다', async () => {
  const h = harness();
  const local = fakeWindow();
  let flushes = 0;
  h.windows.flushRenderer = async () => { flushes += 1; if (flushes === 2) local.destroyed = true; };
  assert.equal(await h.pinning.toggle(local, KEY), false);
  assert.equal(h.entries.has(KEY), false);
  assert.deepEqual(h.log.filter(([s]) => s.startsWith('host')), [
    ['host.open', 'note', { size: SIZE, maximized: false, anchor: ANCHOR }],
    ['host.release', KEY],
  ]);
});

test('Given host.open 실패 When 고정 Then 원래 창을 유지하고 PIN_FAILED를 알린다', async () => {
  const h = harness({ openFails: true });
  const local = fakeWindow();
  assert.equal(await h.pinning.toggle(local, KEY), false);
  assert.deepEqual(h.log, [['preview'], ['flush', 'local'], ['host.release', KEY], ['error', 'PIN_FAILED']]);
  assert.equal(h.entries.has(KEY), false);
});

test('Given 호스트 비정상 종료 When recover 호출 Then 창을 다시 열고 PIN_HOST_EXITED를 알리며 종료 중이면 아무것도 하지 않는다', () => {
  const active = harness();
  active.entries.set(KEY, active.remote);
  active.pinning.recover([KEY]);
  assert.deepEqual(active.log, [['forget', KEY], ['create', 'note', ID], ['error', 'PIN_HOST_EXITED']]);

  const quitting = harness({ quitting: true });
  quitting.pinning.recover([KEY]);
  assert.deepEqual(quitting.log, []);
});
