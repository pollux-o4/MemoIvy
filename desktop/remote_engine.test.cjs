'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRemoteEngine } = require('./remote_engine.cjs');

const channel = (result) => ({ request: async () => result });

// 계약: 캐시 스냅숏의 리비전은 줄어들지 않는다(늦게 온 응답·이벤트가 최신을 덮지 않는다).
test('스냅숏 캐시는 리비전 단조성을 지킨다', async () => {
  const engine = createRemoteEngine(channel({ snapshot: { revision: 1 } }));
  await engine.request('snapshot', {});
  assert.deepEqual(engine.snapshot(), { revision: 1 });
  engine.observe({ event: 'snapshot', snapshot: { revision: 3 } });
  await engine.request('snapshot', {});
  assert.equal(engine.snapshot().revision, 3);
  engine.observe({ event: 'error', error: { snapshot: { revision: 2 } } });
  assert.equal(engine.snapshot().revision, 3);
  engine.observe({ event: 'snapshot', snapshot: { revision: 4 } });
  assert.equal(engine.snapshot().revision, 4);
});

test('요청·저장은 주 프로세스 엔진으로 전달한다', async () => {
  const calls = [];
  const engine = createRemoteEngine({ request: async (method, params) => { calls.push([method, params]); return 'ok'; } });
  assert.equal(await engine.request('create', { baseRevision: 1 }), 'ok');
  await engine.flush();
  assert.deepEqual(calls, [['engine.request', { op: 'create', params: { baseRevision: 1 } }], ['engine.flush', undefined]]);
});
