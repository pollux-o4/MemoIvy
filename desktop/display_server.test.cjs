'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { displayServer, toolkitTheme } = require('./display_server.cjs');

test('Given macOS와 Windows일 때 When displayServer를 고르면 Then notes는 in-process이고 positions는 true다', () => {
  for (const platform of ['win32', 'darwin']) {
    const strategy = displayServer(platform, { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' });
    assert.equal(strategy.notes, 'in-process');
    assert.equal(strategy.positions, true);
    assert.deepEqual(strategy.launchSwitches, []);
  }
});

test('Given X11 Linux 세션일 때 When displayServer를 고르면 Then notes는 in-process이고 positions는 true다', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' });
  assert.equal(strategy.notes, 'in-process');
  assert.equal(strategy.positions, true);
});

// 회귀 방지: 주 프로세스를 XWayland로 돌리면 터치패드 핀치가 끊기고 스크롤이 휠 칸 단위가 된다.
test('Given Wayland 세션일 때 When 어떤 환경 변수를 줘도 Then 주 프로세스는 XWayland 스위치를 받지 않는다', () => {
  for (const env of [{ XDG_SESSION_TYPE: 'wayland', DISPLAY: ':0' }, { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }, { WAYLAND_DISPLAY: 'wayland-0' }, { WAYLAND_DISPLAY: 'wayland-0', MEMOIVY_PIN_HOST: '1' }]) {
    assert.deepEqual(displayServer('linux', env).launchSwitches, []);
  }
});

test('Given XWayland가 있는 Wayland 세션일 때 When displayServer를 고르면 Then notes는 host이고 pinHostSwitches는 x11이다', () => {
  const strategy = displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' });
  assert.equal(strategy.notes, 'host');
  assert.equal(strategy.positions, false);
  assert.deepEqual(strategy.pinHostSwitches, [['ozone-platform', 'x11']]);
  assert.equal(displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0', MEMOIVY_PIN_HOST: '1' }).positions, false);
});

test('Given XWayland가 없는 Wayland 세션일 때 When displayServer를 고르면 Then notes는 in-process이고 positions는 false다', () => {
  const strategy = displayServer('linux', { WAYLAND_DISPLAY: 'wayland-0' });
  assert.equal(strategy.notes, 'in-process');
  assert.equal(strategy.positions, false);
});

test('Given X11 세션에 MEMOIVY_PIN_HOST=1일 때 When displayServer를 고르면 Then notes는 host이고 positions는 true다', () => {
  const strategy = displayServer('linux', { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', MEMOIVY_PIN_HOST: '1' });
  assert.equal(strategy.notes, 'host');
  assert.equal(strategy.positions, true);
});

test('PERF-003 · GTK 테마는 어두움을 포털로 아는 GNOME에서만 고정하고 사용자의 지정을 지킨다', () => {
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }), 'Adwaita');
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', GTK_THEME: 'Yaru' }), undefined);
  assert.equal(toolkitTheme('linux', { XDG_CURRENT_DESKTOP: 'XFCE' }), undefined);
  assert.equal(toolkitTheme('win32', {}), undefined);
});
