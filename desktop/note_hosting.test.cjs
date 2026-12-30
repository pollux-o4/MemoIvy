'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createNoteHosting } = require('./note_hosting.cjs');

function createHarness({ quitting = false, placement = { bounds: { x: 1, y: 2, width: 300, height: 200 }, pinned: true } } = {}) {
  const calls = [];
  let isQuitting = quitting;
  const windows = {
    adopt: (key, win) => calls.push(['adopt', key, win]),
    forget: (key) => calls.push(['forget', key]),
    createLocalWindow: (kind, id) => calls.push(['local', kind, id]),
    broadcastError: (code, message) => calls.push(['error', code, message]),
    isQuitting: () => isQuitting,
  };
  let resolveShown;
  let rejectShown;
  let destroyed = false;
  const fakeWin = {
    isDestroyed: () => destroyed,
    close: () => { destroyed = true; calls.push(['close']); },
  };
  const host = {
    open: (kind, id, key, p) => {
      calls.push(['host.open', kind, id, key, p]);
      const shown = new Promise((resolve, reject) => { resolveShown = resolve; rejectShown = reject; });
      return { window: fakeWin, shown };
    },
  };
  const hosting = createNoteHosting({ windows, host, placementOf: (key) => (key === 'note:a' ? placement : undefined) });
  return {
    hosting,
    calls,
    fakeWin,
    resolveShown: () => resolveShown(),
    rejectShown: (err) => rejectShown(err),
    destroy: () => { destroyed = true; },
    setQuitting: (v) => { isQuitting = v; },
  };
}

test('Given 메모 창을 열 때 When host.open이 반환되면 Then placementOf 결과를 넘기고 shown 전에 adopt한다', async () => {
  const h = createHarness();
  const promise = h.hosting.open('note', 'a', 'note:a');
  assert.deepEqual(h.calls[0], ['host.open', 'note', 'a', 'note:a', { bounds: { x: 1, y: 2, width: 300, height: 200 }, pinned: true }]);
  assert.deepEqual(h.calls[1], ['adopt', 'note:a', h.fakeWin]);
  h.resolveShown();
  await promise;
  assert.equal(h.calls.length, 2);
});

test('Given 호스트 창이 아직 열려 있을 때 When shown이 실패하면 Then forget→createLocalWindow→NOTE_HOST_UNAVAILABLE 순서로 처리한다', async () => {
  const h = createHarness();
  const promise = h.hosting.open('note', 'a', 'note:a');
  h.rejectShown(new Error('boom'));
  await promise;
  assert.deepEqual(h.calls.slice(2), [
    ['close'],
    ['forget', 'note:a'],
    ['local', 'note', 'a'],
    ['error', 'NOTE_HOST_UNAVAILABLE', 'boom'],
  ]);
});

test('Given 이미 닫혔거나 종료 중일 때 When shown이 실패하면 Then 아무것도 하지 않는다', async () => {
  const h1 = createHarness();
  const p1 = h1.hosting.open('note', 'a', 'note:a');
  h1.destroy();
  h1.rejectShown(new Error('closed'));
  await p1;
  assert.equal(h1.calls.length, 2);

  const h2 = createHarness();
  const p2 = h2.hosting.open('note', 'a', 'note:a');
  h2.setQuitting(true);
  h2.rejectShown(new Error('quitting'));
  await p2;
  assert.equal(h2.calls.length, 2);
});

test('Given 호스트가 비정상 종료했을 때 When recover를 호출하면 Then 키마다 로컬로 열고 종료 중이면 안 한다', () => {
  const h = createHarness();
  h.hosting.recover(['note:a', 'note:b']);
  assert.deepEqual(h.calls, [
    ['forget', 'note:a'],
    ['local', 'note', 'a'],
    ['error', 'NOTE_HOST_EXITED', 'The note window process stopped. Notes were reopened without their position.'],
    ['forget', 'note:b'],
    ['local', 'note', 'b'],
    ['error', 'NOTE_HOST_EXITED', 'The note window process stopped. Notes were reopened without their position.'],
  ]);

  const hQuit = createHarness({ quitting: true });
  hQuit.hosting.recover(['note:a']);
  assert.deepEqual(hQuit.calls, []);
});
