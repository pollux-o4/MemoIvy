'use strict';
// 표시 서버 정책 SSoT: 실행 환경별 시작 스위치와 창 고정(항상 위) 수준을 한 곳에서 정한다(NOTE-001).
// Wayland(xdg-shell)에는 항상 위 개념이 없어, Linux Wayland 세션은 XWayland(x11)로 실행해 고정을 보장한다.
// XWayland 투명 창은 투명 영역이 검게 칠해져(둥근 모서리 밖 검은 외곽) 불투명 창을 쓴다.
// ozone-platform은 프로세스 시작 전에만 정해진다. 실행 중 appendSwitch로 넣으면 메인은 Wayland, GPU 프로세스만 X11로 떠 GPU가 죽는다.

const PIN_LEVEL = 'floating';

const STRATEGIES = {
  native: { name: 'native', launchSwitches: [], pinLevel: PIN_LEVEL, transparentWindows: true },
  xwayland: { name: 'xwayland', launchSwitches: [['ozone-platform', 'x11']], pinLevel: PIN_LEVEL, transparentWindows: false },
};

function isWaylandSession(env) {
  return env.XDG_SESSION_TYPE === 'wayland' || Boolean(env.WAYLAND_DISPLAY);
}

/** 플랫폼·환경 변수로 표시 서버 전략을 고른다. MEMOIVY_NATIVE_WAYLAND=1이면 네이티브 Wayland를 유지한다. */
function displayServer(platform, env) {
  if (platform !== 'linux' || env.MEMOIVY_NATIVE_WAYLAND === '1' || !isWaylandSession(env)) return STRATEGIES.native;
  return STRATEGIES.xwayland;
}

module.exports = { displayServer, PIN_LEVEL };
