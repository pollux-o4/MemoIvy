'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createPointerLocator, originOf } = require('./window_locator.cjs');
const { findCookie } = require('./x11_pointer_probe.cjs');

function fakeContents() {
  const contents = new EventEmitter();
  contents.destroyed = false;
  contents.isDestroyed = () => contents.destroyed;
  return contents;
}

function fakeProbe({ stale = { x: 100, y: 200 }, moved = { x: 1500, y: 800 }, hangMoved = false } = {}) {
  const state = { closed: false, shown: false };
  const probe = {
    pointer: async () => stale,
    show: () => { state.shown = true; },
    movedFrom: () => (hangMoved ? new Promise(() => {}) : Promise.resolve(moved)),
    close: () => { state.closed = true; },
  };
  return { probe, state };
}

test('움직이는 중에는 떠나기 직전 마지막 mouseMove와 movedFrom 값을 짝짓는다', async () => {
  const contents = fakeContents();
  const { probe, state } = fakeProbe({ stale: { x: 10, y: 20 }, moved: { x: 1500, y: 820 } });
  const locate = createPointerLocator({ openProbe: async () => probe, timeoutMs: 200 });
  const pending = locate({ webContents: contents });
  await new Promise((resolve) => setImmediate(resolve));
  contents.emit('input-event', {}, { type: 'mouseMove', x: 120, y: 40 });
  contents.emit('input-event', {}, { type: 'mouseMove', x: 200.6, y: 50.3 });
  contents.emit('input-event', {}, { type: 'mouseLeave' });
  const anchor = await pending;
  assert.deepEqual(anchor, { pointer: { x: 1500, y: 820 }, offset: { x: 200.6, y: 50.3 } });
  assert.equal(state.closed, true);
  assert.equal(contents.listenerCount('input-event'), 0);
});

test('움직임이 없으면 떠난 뒤 돌아온 첫 mouseEnter·mouseMove 좌표와 옛 X 좌표를 짝짓는다', async () => {
  const contents = fakeContents();
  const { probe, state } = fakeProbe({ stale: { x: 900, y: 500 }, hangMoved: true });
  const locate = createPointerLocator({ openProbe: async () => probe, timeoutMs: 200 });
  const pending = locate({ webContents: contents });
  await new Promise((resolve) => setImmediate(resolve));
  contents.emit('input-event', {}, { type: 'mouseLeave' });
  contents.emit('input-event', {}, { type: 'mouseEnter', x: 150, y: 80 });
  contents.emit('input-event', {}, { type: 'mouseMove', x: 155, y: 85 });
  const anchor = await pending;
  assert.deepEqual(anchor, { pointer: { x: 900, y: 500 }, offset: { x: 150, y: 80 } });
  assert.equal(state.closed, true);
  assert.equal(contents.listenerCount('input-event'), 0);
});

test('포인터가 창 밖이면 undefined이고 probe를 닫으며 input-event 리스너를 남기지 않는다', async () => {
  const contents = fakeContents();
  const { probe, state } = fakeProbe();
  const locate = createPointerLocator({ openProbe: async () => probe, timeoutMs: 5 });
  const anchor = await locate({ webContents: contents });
  assert.equal(anchor, undefined);
  assert.equal(state.closed, true);
  assert.equal(contents.listenerCount('input-event'), 0);
});

test('openProbe가 실패하면 undefined를 돌려준다', async () => {
  const contents = fakeContents();
  const locate = createPointerLocator({ openProbe: async () => { throw new Error('no X11'); }, timeoutMs: 50 });
  const anchor = await locate({ webContents: contents });
  assert.equal(anchor, undefined);
  assert.equal(contents.listenerCount('input-event'), 0);
});

test('originOf는 undefined·origin·소수 내림·배율 toDip을 처리한다', () => {
  const id = (p) => p;
  assert.equal(originOf(undefined, id), undefined);
  assert.deepEqual(originOf({ origin: { x: 30, y: 40 } }, id), { x: 30, y: 40 });
  assert.deepEqual(originOf({ pointer: { x: 1500, y: 800 }, offset: { x: 200.67, y: 100.9 } }, id), { x: 1300, y: 700 });
  assert.deepEqual(
    originOf({ pointer: { x: 3000, y: 1600 }, offset: { x: 200.6, y: 100.2 } }, (p) => ({ x: p.x / 2, y: p.y / 2 })),
    { x: 1300, y: 700 },
  );
});

test('불변량: 임의의 정수 창 위치와 소수 포인터 500쌍에서 originOf가 창 위치를 정확히 복원한다', () => {
  let seed = 0x12345678;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const id = (p) => p;
  for (let i = 0; i < 500; i += 1) {
    const winX = Math.floor(rand() * 4000) - 2000;
    const winY = Math.floor(rand() * 4000) - 2000;
    const offsetX = rand() * 800;
    const offsetY = rand() * 600;
    const pointer = { x: Math.floor(winX + offsetX), y: Math.floor(winY + offsetY) };
    assert.deepEqual(originOf({ pointer, offset: { x: offsetX, y: offsetY } }, id), { x: winX, y: winY });
  }
});

function xauthEntry(number, name, data) {
  const field = (buf) => {
    const b = Buffer.from(buf);
    const len = Buffer.alloc(2);
    len.writeUInt16BE(b.length, 0);
    return Buffer.concat([len, b]);
  };
  return Buffer.concat([Buffer.from([0x01, 0x00]), field('host'), field(number), field(name), field(data)]);
}

test('findCookie는 다른 디스플레이 항목을 건너뛰고 일치하는 항목을 선택한다', () => {
  const bytes = Buffer.concat([
    xauthEntry('1', 'MIT-MAGIC-COOKIE-1', Buffer.from([1, 2, 3, 4])),
    xauthEntry('0', 'MIT-MAGIC-COOKIE-1', Buffer.from([9, 8, 7, 6])),
  ]);
  const cookie = findCookie(bytes, '0');
  assert.equal(cookie.name.toString(), 'MIT-MAGIC-COOKIE-1');
  assert.deepEqual([...cookie.data], [9, 8, 7, 6]);
});
