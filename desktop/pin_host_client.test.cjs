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
  child.kill = (signal) => { child.killedBy = signal; setImmediate(() => child.emit('exit', null, signal)); };
  child.crash = () => { port.emit('disconnect'); child.emit('exit', 1); };
  const hostChannel = createPeerChannel(port, {
    handlers: {
      theme: ({ dark }) => log.push(['theme', dark]),
      'window.open': (params) => log.push(['open', params]),
      'window.close': ({ key }) => log.push(['close', key]),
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

function harness({ spawn } = {}) {
  const log = []; const lost = []; let spawned = 0; let child;
  const client = createPinHostClient({
    spawnHost: () => { spawned += 1; child = spawn ? spawn(spawned) : fakeHost(log); return child; },
    readyTimeoutMs: READY_TIMEOUT_MS,
    handlers: {},
    isDark: () => true,
    onHostLost: (keys) => lost.push(...keys),
  });
  return { client, log, lost, spawns: () => spawned, child: () => child };
}

test('Given 미리 띄운 호스트 When 두 창을 열면 Then 새로 띄우지 않고 placement와 함께 한 프로세스를 쓴다', async () => {
  const h = harness();
  h.client.warm();
  const placement = { bounds: { x: 10, y: 20, width: 300, height: 200 }, pinned: true };
  await h.client.open('note', 'a', 'note:a', placement).shown;
  await h.client.open('canvas', undefined, 'canvas', undefined).shown;
  assert.equal(h.spawns(), 1);
  assert.equal(h.client.openCount(), 2);
  assert.deepEqual(h.log[0], ['theme', true]); // 창이 뜨기 전에 테마가 먼저 맞는다
  assert.deepEqual(h.log[1], ['open', { kind: 'note', id: 'a', placement }]);
});

test('Given 메모 창을 가진 호스트가 있을 때 When 비정상 종료하면 Then 잃은 창 키를 알린다', async () => {
  const h = harness();
  await h.client.open('note', 'a', 'note:a', {}).shown;
  h.child().crash();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.lost, ['note:a']);
  assert.equal(h.client.isRunning(), false);
});

test('Given 메모 창이 없을 때 When 방송·종료 저장을 하면 Then 호스트를 깨우지 않는다', async () => {
  const h = harness();
  h.client.broadcast({ event: 'snapshot' });
  await h.client.flushAll();
  assert.equal(h.spawns(), 0);
});

// 계약: 시작 확인이 오지 않으면 그 호스트를 종료하고, 다음 고정은 새 호스트로 다시 시도한다.
test('Given 시작 확인이 오지 않는 호스트일 때 When 시간 초과되면 Then 종료하고 다음 창은 새로 띄운다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const children = [];
  const h = harness({ spawn: (n) => { const c = n === 1 ? silentHost() : fakeHost([]); children.push(c); return c; } });
  const opening = assert.rejects(h.client.open('note', 'a', 'note:a', {}).shown, { code: 'PIN_HOST_UNAVAILABLE' });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(READY_TIMEOUT_MS);
  await opening;
  assert.equal(children[0].killed, true);
  await h.client.open('note', 'a', 'note:a', {}).shown;
  assert.equal(h.spawns(), 2);
});

// 계약: 원격 창 닫힘은 창 관리자 목록 정리 콜백(onForget)으로 알린다.
test('Given 원격 창이 열려 있을 때 When 닫으면 Then 목록 정리를 알린다', async () => {
  const forgotten = [];
  const client = createPinHostClient({ spawnHost: () => fakeHost([]), handlers: {}, onHostLost: () => {}, onForget: (key) => forgotten.push(key) });
  const { window: win, shown } = client.open('note', 'a', 'note:a', {});
  await shown;
  win.close();
  assert.deepEqual(forgotten, ['note:a']);
  client.stop();
});

// 계약: 호스트의 메인 스레드가 멈춰 있으면 알림도 통로 끊김도 처리하지 못한다. 종료를 호스트에 맡기지 않는다.
test('Given 창을 띄운 호스트가 멈춰 응답하지 않을 때 When 앱이 끝남 Then 주 프로세스가 강제로 끝내고 창을 되살리지 않는다', async () => {
  const h = harness();
  await h.client.open('note', 'a', 'note:a', {}).shown;
  h.child().disconnect = () => {};
  h.client.stop();
  assert.equal(h.child().killedBy, 'SIGKILL');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.lost, []);
  assert.equal(h.client.isRunning(), false);
});

test('Given 아직 뜨는 중인 호스트 When 앱이 끝남 Then 바로 종료해 고아를 남기지 않고 다시 띄우지 않는다', async () => {
  const starting = silentHost();
  const h = harness({ spawn: () => starting });
  h.client.warm();
  await new Promise((resolve) => setImmediate(resolve));
  h.client.stop();
  assert.equal(starting.killed, true);
  await assert.rejects(h.client.open('note', 'a', 'note:a').shown, { code: 'PIN_HOST_UNAVAILABLE' });
  assert.equal(h.spawns(), 1);
});
