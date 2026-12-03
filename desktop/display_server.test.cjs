'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { displayServer, applyDisplayServer, PIN_LEVEL } = require('./display_server.cjs');

function fakeCommandLine() {
  const calls = [];
  // Electron이 Wayland 세션에서 스스로 채운 값을 흉내 낸다. 판단은 argv로만 해야 한다.
  return { calls, hasSwitch: () => true, appendSwitch(key, value) { calls.push([key, value]); } };
}

test('macOS와 Windows는 네이티브', () => {
  for (const platform of ['win32', 'darwin']) {
    const strategy = displayServer(platform, { WAYLAND_DISPLAY: 'wayland-0' });
    assert.equal(strategy.name, 'native');
    assert.deepEqual(strategy.switches, []);
  }
});

test('X11 Linux 세션은 네이티브', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'x11' });
  assert.equal(strategy.name, 'native');
  assert.deepEqual(strategy.switches, []);
});

test('Wayland Linux 세션은 XWayland', () => {
  const byType = displayServer('linux', { XDG_SESSION_TYPE: 'wayland' });
  assert.equal(byType.name, 'xwayland');
  assert.deepEqual(byType.switches, [['ozone-platform', 'x11']]);

  const byDisplay = displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0' });
  assert.equal(byDisplay.name, 'xwayland');
});

test('MEMOIVY_NATIVE_WAYLAND=1이면 Wayland에서도 네이티브', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'wayland', MEMOIVY_NATIVE_WAYLAND: '1' });
  assert.equal(strategy.name, 'native');
  assert.deepEqual(strategy.switches, []);
});

test('두 전략 모두 고정 수준은 PIN_LEVEL', () => {
  assert.equal(displayServer('linux', { XDG_SESSION_TYPE: 'wayland' }).pinLevel, PIN_LEVEL);
  assert.equal(displayServer('darwin', {}).pinLevel, PIN_LEVEL);
  assert.equal(PIN_LEVEL, 'floating');
});

const wayland = displayServer('linux', { XDG_SESSION_TYPE: 'wayland' });

test('명령줄에 지정이 없으면 Electron 기본값을 ozone-platform=x11로 덮어쓴다', () => {
  const commandLine = fakeCommandLine();
  applyDisplayServer(commandLine, wayland, ['electron', '.']);
  assert.deepEqual(commandLine.calls, [['ozone-platform', 'x11']]);
});

test('사용자가 명령줄로 준 ozone-platform은 덮어쓰지 않는다', () => {
  for (const argv of [['electron', '--ozone-platform=wayland', '.'], ['electron', '--ozone-platform', 'wayland']]) {
    const commandLine = fakeCommandLine();
    applyDisplayServer(commandLine, wayland, argv);
    assert.deepEqual(commandLine.calls, []);
  }
});

test('네이티브 전략은 스위치를 추가하지 않는다', () => {
  const commandLine = fakeCommandLine();
  applyDisplayServer(commandLine, displayServer('darwin', {}), ['electron', '.']);
  assert.deepEqual(commandLine.calls, []);
});
