'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { missingSwitches, toArgs, applySwitches, forwardedArgs, PROCESS_MODEL_SWITCHES, HOST_INHERITED_SWITCHES } = require('./chromium_switches.cjs');

const ozone = [['ozone-platform', 'x11']];

test('스위치를 명령줄 인자로 바꾼다', () => {
  assert.deepEqual(toArgs([...ozone, ['process-per-site', '']]), ['--ozone-platform=x11', '--process-per-site']);
});

test('argv에 빠진 스위치만 남긴다', () => {
  assert.deepEqual(missingSwitches(ozone, ['electron', '.']), ozone);
  assert.deepEqual(missingSwitches(ozone, ['electron', '--ozone-platform=x11', '.']), []);
  assert.deepEqual(missingSwitches(ozone, ['electron', '--ozone-platform', 'wayland']), []);
});

test('실행기가 toArgs로 붙이면 재실행 대상이 없다', () => {
  assert.deepEqual(missingSwitches(ozone, ['electron', ...toArgs(ozone), '.']), []);
});

test('실행 중 스위치는 argv에 없을 때만 넣는다', () => {
  const calls = [];
  const commandLine = { appendSwitch: (key, value) => calls.push([key, value]) };
  applySwitches(commandLine, PROCESS_MODEL_SWITCHES, ['electron', '.']);
  applySwitches(commandLine, PROCESS_MODEL_SWITCHES, ['electron', '--process-per-site', '--enable-features=X', '.']);
  assert.deepEqual(calls, [...PROCESS_MODEL_SWITCHES, ['disable-features', 'WaylandWpColorManagerV1']]);
});

test('호스트 상속 스위치는 argv에 있을 때만 전달한다', () => {
  assert.deepEqual(forwardedArgs(HOST_INHERITED_SWITCHES, ['memoivy']), []);
  assert.deepEqual(forwardedArgs(HOST_INHERITED_SWITCHES, ['memoivy', '--no-sandbox']), ['--no-sandbox']);
});
