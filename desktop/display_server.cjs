'use strict';
// 표시 서버 정책 SSoT: 실행 환경별 Chromium 스위치와 창 고정(항상 위) 수준을 한 곳에서 정한다(NOTE-001).
// Wayland(xdg-shell)에는 항상 위 개념이 없어, Linux Wayland 세션은 XWayland(x11)로 실행해 고정을 보장한다.

const PIN_LEVEL = 'floating';

const STRATEGIES = {
  native: { name: 'native', switches: [], pinLevel: PIN_LEVEL },
  xwayland: { name: 'xwayland', switches: [['ozone-platform', 'x11']], pinLevel: PIN_LEVEL },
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
