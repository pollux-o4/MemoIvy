'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { displayServer, PIN_LEVEL } = require('./display_server.cjs');


test('macOS와 Windows는 네이티브', () => {
  for (const platform of ['win32', 'darwin']) {
    const strategy = displayServer(platform, { WAYLAND_DISPLAY: 'wayland-0' });
    assert.equal(strategy.name, 'native');
    assert.deepEqual(strategy.launchSwitches, []);
  }
});

test('X11 Linux 세션은 네이티브', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'x11' });
  assert.equal(strategy.name, 'native');
  assert.deepEqual(strategy.launchSwitches, []);
});

test('Wayland Linux 세션은 XWayland', () => {
  const byType = displayServer('linux', { XDG_SESSION_TYPE: 'wayland' });
  assert.equal(byType.name, 'xwayland');
  assert.deepEqual(byType.launchSwitches, [['ozone-platform', 'x11']]);

  const byDisplay = displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0' });
  assert.equal(byDisplay.name, 'xwayland');
});

test('MEMOIVY_NATIVE_WAYLAND=1이면 Wayland에서도 네이티브', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'wayland', MEMOIVY_NATIVE_WAYLAND: '1' });
  assert.equal(strategy.name, 'native');
  assert.deepEqual(strategy.launchSwitches, []);
});

test('두 전략 모두 고정 수준은 PIN_LEVEL', () => {
  assert.equal(displayServer('linux', { XDG_SESSION_TYPE: 'wayland' }).pinLevel, PIN_LEVEL);
  assert.equal(displayServer('darwin', {}).pinLevel, PIN_LEVEL);
  assert.equal(PIN_LEVEL, 'floating');
});

test('XWayland만 투명 창을 끈다', () => {
  assert.equal(displayServer('linux', { XDG_SESSION_TYPE: 'wayland' }).transparentWindows, false);
  assert.equal(displayServer('linux', { XDG_SESSION_TYPE: 'x11' }).transparentWindows, true);
  assert.equal(displayServer('win32', {}).transparentWindows, true);
});
