'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createPeerChannel } = require('./peer_channel.cjs');

/** 메모리 안에서 이어진 두 IPC 포트. 실제 IPC처럼 비동기로 전달한다. */
function portPair() {
  const a = new EventEmitter(); const b = new EventEmitter();
  a.send = (message) => setImmediate(() => b.emit('message', structuredClone(message)));
  b.send = (message) => setImmediate(() => a.emit('message', structuredClone(message)));
  return [a, b];
}

/** 앞서 보낸 메시지가 모두 처리됐음을 시간 대신 순서로 확인한다: 통로는 순서를 지키므로 뒤따른 요청의 응답이 오면 앞선 것은 끝났다. */
const delivered = (port) => assert.rejects(createPeerChannel(port).request('fence'), { code: 'PEER_UNKNOWN_METHOD' });

test('요청은 상대 처리표의 결과·오류(code·snapshot 보존)로 끝난다', async () => {
  const [a, b] = portPair();
  const client = createPeerChannel(a);
  createPeerChannel(b, { handlers: { add: ({ x, y }) => x + y, fail: () => { throw Object.assign(new Error('nope'), { code: 'CONFLICT', snapshot: { revision: 3 } }); } } });
  assert.equal(await client.request('add', { x: 2, y: 3 }), 5);
  await assert.rejects(client.request('fail'), { message: 'nope', code: 'CONFLICT', snapshot: { revision: 3 } });
  await assert.rejects(client.request('missing'), { code: 'PEER_UNKNOWN_METHOD' });
  assert.equal(client.pendingCount(), 0);
});

test('알림은 응답 없이 처리표로 전달된다', async () => {
  const [a, b] = portPair();
  const seen = new Promise((resolve) => createPeerChannel(b, { handlers: { ping: resolve } }));
  createPeerChannel(a).notify('ping', { n: 1 });
  assert.deepEqual(await seen, { n: 1 });
});

// 자원 회귀 방지: 대기 표는 응답·시간 초과·종료 어느 경로로도 비워져야 한다.
test('시간 초과와 통로 종료는 대기 요청을 모두 거절하고 표를 비운다', async () => {
  const [a] = portPair();
  const client = createPeerChannel(a, { timeoutMs: 10 });
  await assert.rejects(client.request('silent'), { code: 'PEER_TIMEOUT' });
  assert.equal(client.pendingCount(), 0);

  const slow = createPeerChannel(portPair()[0], { timeoutMs: 10_000 });
  const pending = [slow.request('a'), slow.request('b')];
  slow.close();
  for (const request of pending) await assert.rejects(request, { code: 'PEER_CLOSED' });
  assert.equal(slow.pendingCount(), 0);
  await assert.rejects(slow.request('after'), { code: 'PEER_CLOSED' });
});

test('포트가 끊기면 닫힘을 알린다', () => {
  const [a] = portPair();
  let reason;
  createPeerChannel(a, { onClose: (why) => { reason = why; } });
  a.emit('disconnect');
  assert.equal(reason, 'Peer disconnected');
});

test('다른 프로토콜 버전의 메시지는 무시한다', async () => {
  const [a, b] = portPair();
  let called = false;
  createPeerChannel(b, { handlers: { x: () => { called = true; } } });
  a.send({ v: 999, method: 'x' });
  await delivered(a);
  assert.equal(called, false);
});

// 계약: 처리기가 Error가 아닌 값을 던져도 상대는 시간 초과 대신 즉시 오류 응답을 받는다.
test('Error가 아닌 throw도 즉시 오류 응답으로 끝난다', async () => {
  const [a, b] = portPair();
  const client = createPeerChannel(a, { timeoutMs: 1000 });
  createPeerChannel(b, { handlers: { bad: () => { throw 'plain'; } } });
  await assert.rejects(client.request('bad'), { message: 'plain', code: 'PEER_ERROR' });
});

// 계약: method가 문자열이 아닌 메시지는 처리표에 닿지 않는다.
test('형식이 틀린 메시지는 무시한다', async () => {
  const [a, b] = portPair();
  let called = false;
  createPeerChannel(b, { handlers: { toString: () => { called = true; } } });
  a.send({ v: 1, method: { toString: 'x' } });
  await delivered(a);
  assert.equal(called, false);
});
