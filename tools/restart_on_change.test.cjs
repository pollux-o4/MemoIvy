'use strict';
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { restartOnChange } = require('./restart_on_change.cjs');

test('Given 실행 중인 앱 When 데스크톱 코드가 잇따라 바뀜 Then 본체를 한 번만 정상 종료하고 새 코드로 다시 띄운다', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memoivy-dev-'));
  const events = new EventEmitter();
  const launched = [];
  const exits = [];
  const runner = restartOnChange({
    dir,
    settleMs: 30,
    onExit: (code) => exits.push(code),
    launch: () => {
      const child = Object.assign(new EventEmitter(), { kill: (signal) => { child.signal = signal; child.emit('exit', 0); } });
      launched.push(child);
      events.emit('launch');
      return child;
    },
  });
  t.after(() => { runner.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  fs.writeFileSync(path.join(dir, 'main.test.cjs'), '');
  await delay(80);
  assert.equal(launched.length, 1, '테스트 파일은 실행 코드가 아니다');

  const again = once(events, 'launch');
  fs.writeFileSync(path.join(dir, 'main.cjs'), '1');
  fs.writeFileSync(path.join(dir, 'pin_host_role.cjs'), '1');
  await again;
  await delay(80);
  assert.equal(launched.length, 2);
  assert.equal(launched[0].signal, 'SIGTERM');
  assert.deepEqual(exits, []);

  launched[1].emit('exit', 0);
  assert.deepEqual(exits, [0], '사용자가 끄면 다시 띄우지 않는다');
});
