'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromiumSwitches, applySwitches, PROCESS_MODEL_SWITCHES } = require('./chromium_switches.cjs');
const { displayServer } = require('./display_server.cjs');

function fakeCommandLine() {
  const calls = [];
  // Electron이 Wayland 세션에서 스스로 채운 값을 흉내 낸다. 판단은 argv로만 해야 한다.
  return { calls, hasSwitch: () => true, appendSwitch(key, value) { calls.push([key, value]); } };
}

test('모든 플랫폼에서 렌더러를 출처별로 공유한다', () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    assert.deepEqual(chromiumSwitches(platform, {}).slice(-PROCESS_MODEL_SWITCHES.length), PROCESS_MODEL_SWITCHES);
  }
});

test('Linux Wayland는 표시 서버 스위치를 함께 낸다', () => {
  assert.deepEqual(chromiumSwitches('linux', { XDG_SESSION_TYPE: 'wayland' })[0], ['ozone-platform', 'x11']);
});

const wayland = displayServer('linux', { XDG_SESSION_TYPE: 'wayland' });

test('명령줄에 지정이 없으면 Electron 기본값을 ozone-platform=x11로 덮어쓴다', () => {
  const commandLine = fakeCommandLine();
  applySwitches(commandLine, wayland.switches, ['electron', '.']);
  assert.deepEqual(commandLine.calls, [['ozone-platform', 'x11']]);
});

test('사용자가 명령줄로 준 ozone-platform은 덮어쓰지 않는다', () => {
  for (const argv of [['electron', '--ozone-platform=wayland', '.'], ['electron', '--ozone-platform', 'wayland']]) {
    const commandLine = fakeCommandLine();
    applySwitches(commandLine, wayland.switches, argv);
    assert.deepEqual(commandLine.calls, []);
  }
});

test('적용할 스위치가 없으면 아무것도 추가하지 않는다', () => {
  const commandLine = fakeCommandLine();
  applySwitches(commandLine, [], ['electron', '.']);
  assert.deepEqual(commandLine.calls, []);
});
