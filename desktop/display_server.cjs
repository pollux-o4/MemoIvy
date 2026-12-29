'use strict';
// 표시 서버 정책 SSoT: 실행 환경별 시작 스위치와 창 고정 방식을 한 곳에서 정한다(NOTE-001).
// Linux Wayland: 주 프로세스는 네이티브 Wayland로 실행해 터치패드 핀치·부드러운 스크롤을 지킨다.
// Wayland(xdg-shell)에는 항상 위 개념이 없어, 고정한 창만 XWayland(x11) 고정 창 호스트 프로세스로 옮긴다.
// ozone-platform은 프로세스 시작 전에만 정해진다. 실행 중 appendSwitch로 넣으면 메인은 Wayland, GPU 프로세스만 X11로 떠 GPU가 죽는다.

const XWAYLAND = [['ozone-platform', 'x11']];

const STRATEGIES = Object.freeze({
  /** 같은 프로세스에서 setAlwaysOnTop으로 고정한다(Windows·macOS·X11). */
  native: Object.freeze({ name: 'native', launchSwitches: [], pinning: 'in-process', pinHostSwitches: [] }),
  /** 주 프로세스는 Wayland, 고정 창만 XWayland 호스트로 옮긴다. */
  waylandPinHost: Object.freeze({ name: 'wayland-pin-host', launchSwitches: [], pinning: 'host', pinHostSwitches: XWAYLAND }),
  /** 검증용: X11 세션에서도 고정 창 호스트 경로를 실행한다(MEMOIVY_PIN_HOST=1). */
  forcedPinHost: Object.freeze({ name: 'forced-pin-host', launchSwitches: [], pinning: 'host', pinHostSwitches: XWAYLAND }),
});

function isWaylandSession(env) {
  return env.XDG_SESSION_TYPE === 'wayland' || Boolean(env.WAYLAND_DISPLAY);
}

/**
 * 플랫폼·환경 변수로 표시 서버 전략을 고른다. 프로세스당 한 번 고르고 결과를 주입한다.
 * XWayland가 없으면(DISPLAY 없음) 호스트를 띄울 수 없어 같은 프로세스 고정으로 물러난다.
 */
function displayServer(platform, env) {
  if (platform !== 'linux') return STRATEGIES.native;
  if (env.MEMOIVY_PIN_HOST === '1') return STRATEGIES.forcedPinHost;
  if (isWaylandSession(env) && env.DISPLAY) return STRATEGIES.waylandPinHost;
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
