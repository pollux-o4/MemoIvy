'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launchArgs, missingLaunchArgs, applySwitches, PROCESS_MODEL_SWITCHES } = require('./chromium_switches.cjs');

const wayland = { XDG_SESSION_TYPE: 'wayland' };

test('Linux Wayland는 XWayland 시작 인자를 낸다', () => {
  assert.deepEqual(launchArgs('linux', wayland), ['--ozone-platform=x11']);
  assert.deepEqual(launchArgs('win32', wayland), []);
  assert.deepEqual(launchArgs('linux', { XDG_SESSION_TYPE: 'x11' }), []);
});

test('argv에 빠진 시작 인자만 재실행 대상으로 낸다', () => {
  assert.deepEqual(missingLaunchArgs('linux', wayland, ['electron', '.']), ['--ozone-platform=x11']);
  assert.deepEqual(missingLaunchArgs('linux', wayland, ['electron', '--ozone-platform=x11', '.']), []);
  assert.deepEqual(missingLaunchArgs('linux', wayland, ['electron', '--ozone-platform', 'wayland']), []);
  assert.deepEqual(missingLaunchArgs('win32', {}, ['MemoIvy.exe']), []);
});

test('실행기가 launchArgs를 붙이면 재실행하지 않는다', () => {
  const argv = ['electron', ...launchArgs('linux', wayland), '.'];
  assert.deepEqual(missingLaunchArgs('linux', wayland, argv), []);
});

test('실행 중 스위치는 argv에 없을 때만 넣는다', () => {
  const calls = [];
  const commandLine = { appendSwitch: (key, value) => calls.push([key, value]) };
  applySwitches(commandLine, PROCESS_MODEL_SWITCHES, ['electron', '.']);
  applySwitches(commandLine, PROCESS_MODEL_SWITCHES, ['electron', '--process-per-site', '.']);
  assert.deepEqual(calls, [['process-per-site', '']]);
});
