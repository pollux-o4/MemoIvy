'use strict';
// 표시 서버 정책 SSoT: 실행 환경별 시작 스위치와 메모 창을 여는 곳을 한 곳에서 정한다(NOTE-001).
// Linux Wayland: 주 프로세스는 네이티브 Wayland로 실행해 터치패드 핀치·부드러운 스크롤을 지킨다.
// Wayland(xdg-shell)는 창 자리를 알려 주지도 정하게 하지도 않고 항상 위 개념도 없어, 메모 창은 XWayland(x11) 호스트 프로세스에 연다.
// ozone-platform은 프로세스 시작 전에만 정해진다. 실행 중 appendSwitch로 넣으면 메인은 Wayland, GPU 프로세스만 X11로 떠 GPU가 죽는다.

const XWAYLAND = [['ozone-platform', 'x11']];

const STRATEGIES = Object.freeze({
  /** 메모 창도 주 프로세스에 연다(Windows·macOS·X11). */
  native: Object.freeze({ name: 'native', launchSwitches: [], notes: 'in-process', positions: true, pinHostSwitches: [] }),
  /** XWayland가 없는 Wayland: 자리 기억과 항상 위 없이 주 프로세스에 연다. */
  waylandOnly: Object.freeze({ name: 'wayland-only', launchSwitches: [], notes: 'in-process', positions: false, pinHostSwitches: [] }),
  /** 주 프로세스는 Wayland, 메모 창은 XWayland 호스트에 연다. */
  waylandNoteHost: Object.freeze({ name: 'wayland-note-host', launchSwitches: [], notes: 'host', positions: false, pinHostSwitches: XWAYLAND }),
  /** 검증용: X11 세션에서도 호스트 경로를 실행한다(MEMOIVY_PIN_HOST=1). */
  forcedNoteHost: Object.freeze({ name: 'forced-note-host', launchSwitches: [], notes: 'host', positions: true, pinHostSwitches: XWAYLAND }),
});

function isWaylandSession(env) {
  return env.XDG_SESSION_TYPE === 'wayland' || Boolean(env.WAYLAND_DISPLAY);
}

/**
 * 플랫폼·환경 변수로 표시 서버 전략을 고른다. 프로세스당 한 번 고르고 결과를 주입한다.
 * XWayland가 없으면(DISPLAY 없음) 호스트를 띄울 수 없어 주 프로세스에 연다.
 */
function displayServer(platform, env) {
  if (platform !== 'linux') return STRATEGIES.native;
  if (isWaylandSession(env)) return env.DISPLAY ? STRATEGIES.waylandNoteHost : STRATEGIES.waylandOnly;
  if (env.MEMOIVY_PIN_HOST === '1') return STRATEGIES.forcedNoteHost;
  return STRATEGIES.native;
}

/**
 * GTK 테마(PERF-003). 화면은 앱이 직접 그리는데도 데스크톱 테마(CSS)를 켤 때와 색상 모드를 받을 때 두 번 읽어 약 70ms를 쓴다.
 * 밝고 어두움은 GNOME이 포털로 알려 주므로 GTK 내장 테마로 바꾼다. 포털이 불확실한 데스크톱은 테마로 어두움을 판정하므로 그대로 둔다.
 */
function toolkitTheme(platform, env) {
  if (platform !== 'linux' || env.GTK_THEME) return undefined;
  return (env.XDG_CURRENT_DESKTOP ?? '').split(':').includes('GNOME') ? 'Adwaita' : undefined;
}

module.exports = { displayServer, toolkitTheme };
