'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createPinHostClient } = require('./pin_host_client.cjs');
const { createPeerChannel } = require('./peer_channel.cjs');

/** 호스트 프로세스 대역: 주 프로세스 쪽 ChildProcess와 호스트 쪽 process 포트를 잇는다. */
function fakeHost(log) {
  const child = new EventEmitter(); const port = new EventEmitter();
  child.send = (m) => setImmediate(() => port.emit('message', structuredClone(m)));
  port.send = (m) => setImmediate(() => child.emit('message', structuredClone(m)));
  child.disconnect = () => { port.emit('disconnect'); setImmediate(() => child.emit('exit', 0)); };
  child.crash = () => { port.emit('disconnect'); child.emit('exit', 1); };
  const hostChannel = createPeerChannel(port, {
    handlers: {
      'window.open': (params) => log.push(['open', params.kind]),
      'window.flush': ({ key }) => { log.push(['flush', key]); return { size: { width: 400, height: 500 } }; },
      'window.close': ({ key }) => log.push(['close', key]),
      'host.quit': () => log.push(['quit']),
    },
  });
  setImmediate(() => hostChannel.notify('host.ready'));
  return child;
}

function silentHost() {
  const child = new EventEmitter();
  child.send = () => {};
  child.kill = () => { child.killed = true; setImmediate(() => child.emit('exit', null)); };
  return child;
}

const READY_TIMEOUT_MS = 10_000;

function harness({ idleMs = 20, spawn } = {}) {
  const log = []; const lost = []; let spawned = 0; let child;
  const client = createPinHostClient({
    spawnHost: () => { spawned += 1; child = spawn ? spawn(spawned) : fakeHost(log); return child; },
    readyTimeoutMs: READY_TIMEOUT_MS,
    handlers: {},
    onHostLost: (keys) => lost.push(...keys),
    idleMs,
  });
  return { client, log, lost, spawns: () => spawned, child: () => child };
}

// 자원 회귀 방지: 고정 창이 없으면 호스트 프로세스를 띄우지 않는다.
test('호스트는 첫 고정 때만 뜨고 여러 고정 창이 한 프로세스를 함께 쓴다', async () => {
  const h = harness();
  assert.equal(h.spawns(), 0);
  assert.equal(h.client.isRunning(), false);
  await h.client.open('note', 'a', 'note:a', { width: 1, height: 1 });
  await h.client.open('canvas', undefined, 'canvas', { width: 1, height: 1 });
  assert.equal(h.spawns(), 1);
  assert.equal(h.client.openCount(), 2);
});

test('마지막 고정 창이 사라지면 유휴 시간 뒤 호스트를 내린다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness({ idleMs: 10 });
  const win = await h.client.open('note', 'a', 'note:a', { width: 1, height: 1 });
  win.close();
  assert.equal(win.isDestroyed(), true);
  t.mock.timers.tick(40);
  assert.equal(h.client.isRunning(), false);
  assert.deepEqual(h.lost, []);
});

// 유휴 시간은 가짜 시계로 흘려 부하와 무관하게 같은 순서를 만든다.
test('유휴 시간 안에 다시 고정하면 호스트를 재사용한다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness({ idleMs: 50 });
  (await h.client.open('note', 'a', 'note:a', {})).close();
  await h.client.open('note', 'b', 'note:b', {});
  t.mock.timers.tick(70);
  assert.equal(h.spawns(), 1);
  assert.equal(h.client.isRunning(), true);
});

test('고정 해제는 호스트 창 초안을 먼저 저장하고 크기를 돌려받는다', async () => {
  const h = harness();
  await h.client.open('note', 'a', 'note:a', {});
  assert.deepEqual(await h.client.detach('note:a'), { size: { width: 400, height: 500 } });
  h.client.release('note:a');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.log.slice(1), [['flush', 'note:a'], ['close', 'note:a']]);
});

test('고정 창을 가진 호스트가 비정상 종료하면 잃은 창 키를 알린다', async () => {
  const h = harness();
  await h.client.open('note', 'a', 'note:a', {});
  h.child().crash();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.lost, ['note:a']);
  assert.equal(h.client.isRunning(), false);
});

test('방송·종료 저장은 고정 창이 없으면 호스트를 깨우지 않는다', async () => {
  const h = harness();
  h.client.broadcast({ event: 'snapshot' });
  await h.client.flushAll();
  assert.equal(h.spawns(), 0);
});

// 계약: 시작 확인이 오지 않으면 그 호스트를 종료하고, 다음 고정은 새 호스트로 다시 시도한다.
test('시작 시간 초과 호스트는 종료되고 다음 고정은 새로 띄운다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const children = [];
  const h = harness({ spawn: (n) => { const c = n === 1 ? silentHost() : fakeHost([]); children.push(c); return c; } });
  const opening = assert.rejects(h.client.open('note', 'a', 'note:a', {}), { code: 'PIN_HOST_UNAVAILABLE' });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(READY_TIMEOUT_MS);
  await opening;
  assert.equal(children[0].killed, true);
  await h.client.open('note', 'a', 'note:a', {});
  assert.equal(h.spawns(), 2);
});

// 계약: 내리는 중인 호스트는 재사용하지 않는다. 그 종료를 기다린 뒤 새 호스트를 띄운다(프로필 잠금 경합 방지).
test('유휴 종료 직후 고정은 종료를 기다려 새 호스트를 띄운다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness({ idleMs: 1 });
  (await h.client.open('note', 'a', 'note:a', {})).close();
  t.mock.timers.tick(5);
  await h.client.open('note', 'b', 'note:b', {});
  assert.equal(h.spawns(), 2);
  assert.equal(h.client.openCount(), 1);
  assert.deepEqual(h.lost, []);
});

// 계약: 원격 창 닫힘은 창 관리자 목록 정리 콜백(onForget)으로 알린다.
test('원격 창을 닫으면 목록 정리를 알린다', async () => {
  const forgotten = [];
  const client = createPinHostClient({ spawnHost: () => fakeHost([]), handlers: {}, onHostLost: () => {}, onForget: (key) => forgotten.push(key) });
  (await client.open('note', 'a', 'note:a', {})).close();
  assert.deepEqual(forgotten, ['note:a']);
  client.stop();
});
