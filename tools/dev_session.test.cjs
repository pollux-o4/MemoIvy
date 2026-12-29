'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const { claimDevSession, sessionAddress } = require('./dev_session.cjs');

/** 정리에 시간이 걸리는 개발 실행. 끝나기 직전에 저장을 알린다. */
const PREVIOUS = `
const { claimDevSession } = require(process.argv[1]);
const alive = setInterval(() => {}, 1000);
claimDevSession({ address: process.argv[2], onReplaced: () => setTimeout(() => { process.stdout.write('saved'); clearInterval(alive); }, 150) }).then(() => process.stdout.write('ready'));
`;

async function startPrevious(t, address) {
  const child = spawn(process.execPath, ['-e', PREVIOUS, path.join(__dirname, 'dev_session.cjs'), address], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => child.kill('SIGKILL'));
  const run = { child, output: '' };
  child.stdout.on('data', (chunk) => { run.output += chunk; });
  await once(child.stdout, 'data');
  return run;
}

test('Given 켜져 있는 개발 앱 When 다시 실행 Then 이전 앱이 저장하고 끝난 뒤 자리를 넘겨받는다', async (t) => {
  const address = sessionAddress(`test-${process.pid}-a`);
  const previous = await startPrevious(t, address);
  const exited = once(previous.child, 'close');
  assert.deepEqual(await claimDevSession({ address, onReplaced: () => {} }), { replaced: true });
  assert.deepEqual(await exited, [0, null]);
  assert.equal(previous.output, 'readysaved');
});

test('Given 비정상 종료한 개발 앱 When 다시 실행 Then 남은 흔적에 막히지 않고 시작한다', async (t) => {
  const address = sessionAddress(`test-${process.pid}-b`);
  const previous = await startPrevious(t, address);
  previous.child.kill('SIGKILL');
  await once(previous.child, 'close');
  assert.deepEqual(await claimDevSession({ address, onReplaced: () => {} }), { replaced: false });
});
