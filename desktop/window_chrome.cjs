'use strict';

/**
 * 플랫폼별 창 바탕 정책. Linux는 투명 창으로 GTK CSD 둥근 모서리를 그린다(WM 타일링 정상).
 * Windows·macOS는 투명 프레임 없는 창이 Aero Snap(Win+화살표)·최대화에서 빠지므로 불투명 창을 쓴다.
 * 표시 서버가 투명 창을 못 그리면(XWayland) Linux도 불투명 창을 쓴다(display_server.transparentWindows).
 * 렌더러는 이 정책을 직접 판정하지 않고 DesktopBridge.onWindowState의 rounded로 받는다(투명 창 = 둥근 모서리).
 */
function windowChrome(platform, dark = false, transparentWindows = true) {
  if (platform === 'linux' && transparentWindows) return { transparent: true, backgroundColor: '#00000000' };
  return { transparent: false, backgroundColor: dark ? '#242424' : '#f5f5f5' };
}

module.exports = { windowChrome };
