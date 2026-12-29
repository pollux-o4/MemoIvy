'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { installIpc } = require('./ipc_router.cjs');

const windowState = { maximized: false, rounded: true, alwaysOnTop: false };

/** 창이 첫 그리기에 받는 값. 실제 IPC 등록을 거쳐 부른다. */
function openWith(engineRuntime) {
  const handlers = new Map();
  installIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler), on: () => {} },
    engineRuntime,
    windowManager: { assertSender: () => ({}), windowState: () => windowState },
  });
  return handlers.get('memoivy:opening')({});
}

test('PERF-003 · 이미 받은 데이터는 엔진에 다시 묻지 않고 창에 넘긴다', async () => {
  const snapshot = { revision: 3, notes: [] };
  const request = () => assert.fail('엔진에 다시 물었다');
  assert.deepEqual(await openWith({ snapshot: () => snapshot, request }), { snapshot, windowState });
});

test('PERF-003 · 아직 받은 데이터가 없으면 엔진에 묻고, 실패해도 창 상태는 넘긴다', async () => {
  const snapshot = { revision: 1, notes: [] };
  assert.deepEqual(await openWith({ snapshot: () => undefined, request: async () => ({ snapshot }) }), { snapshot, windowState });
  assert.deepEqual(await openWith({ snapshot: () => undefined, request: async () => { throw new Error('engine down'); } }), { snapshot: undefined, windowState });
});
