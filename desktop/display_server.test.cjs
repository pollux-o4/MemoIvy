'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { displayServer, toolkitTheme } = require('./display_server.cjs');

test('macOS와 Windows는 같은 프로세스에서 고정', () => {
  for (const platform of ['win32', 'darwin']) {
    const strategy = displayServer(platform, { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' });
    assert.equal(strategy.pinning, 'in-process');
    assert.deepEqual(strategy.launchSwitches, []);
  }
});

test('X11 Linux 세션은 같은 프로세스에서 고정', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' });
  assert.equal(strategy.pinning, 'in-process');
});

// 회귀 방지: 주 프로세스를 XWayland로 돌리면 터치패드 핀치가 끊기고 스크롤이 휠 칸 단위가 된다.
test('Wayland 세션의 주 프로세스는 어떤 설정에서도 XWayland 스위치를 받지 않는다', () => {
  for (const env of [{ XDG_SESSION_TYPE: 'wayland', DISPLAY: ':0' }, { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }, { WAYLAND_DISPLAY: 'wayland-0' }, { WAYLAND_DISPLAY: 'wayland-0', MEMOIVY_PIN_HOST: '1' }]) {
    assert.deepEqual(displayServer('linux', env).launchSwitches, []);
  }
});

test('Wayland 세션은 고정 창만 XWayland 호스트로 옮긴다', () => {
  const strategy = displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' });
  assert.equal(strategy.pinning, 'host');
  assert.deepEqual(strategy.pinHostSwitches, [['ozone-platform', 'x11']]);
});

test('XWayland가 없는 Wayland 세션은 같은 프로세스 고정으로 물러난다', () => {
  assert.equal(displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0' }).pinning, 'in-process');
});

test('MEMOIVY_PIN_HOST=1이면 X11에서도 호스트 경로를 쓴다(e2e 검증용)', () => {
  assert.equal(displayServer('linux', { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', MEMOIVY_PIN_HOST: '1' }).pinning, 'host');
});

test('PERF-003 · GTK 테마는 어두움을 포털로 아는 GNOME에서만 고정하고 사용자의 지정을 지킨다', () => {
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }), 'Adwaita');
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', GTK_THEME: 'Yaru' }), undefined);
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'XFCE' }), undefined);
  assert.equal(toolkitTheme('win32', {}), undefined);
});
