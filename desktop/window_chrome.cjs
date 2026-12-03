'use strict';

/**
 * 플랫폼별 창 바탕 정책. Linux는 투명 창으로 GTK CSD 둥근 모서리를 그린다(WM 타일링 정상).
 * Windows·macOS는 투명 프레임 없는 창이 Aero Snap(Win+화살표)·최대화에서 빠지므로 불투명 창을 쓴다.
 * 투명 창은 시스템 그림자가 없어 창 둘레 SHADOW_INSET 여백에 렌더러가 그림자를 그린다(app.css --memoivy-frame-inset과 같은 값).
 * 렌더러는 이 정책을 직접 판정하지 않고 DesktopBridge.onWindowState의 rounded로 받는다(투명 창 = 둥근 모서리).
 */
const SHADOW_INSET = 12;

function windowChrome(platform, dark = false) {
  if (platform === 'linux') return { transparent: true, backgroundColor: '#00000000' };
  return { transparent: false, backgroundColor: dark ? '#242424' : '#f5f5f5' };
}

/** 창 종류 크기에 그림자 여백을 더한다. 콘텐츠 크기는 플랫폼과 무관하게 같다. */
function windowSize(size, chrome) {
  if (!chrome.transparent) return size;
  const pad = SHADOW_INSET * 2;
  return { width: size.width + pad, height: size.height + pad, minWidth: size.minWidth + pad, minHeight: size.minHeight + pad };
}

module.exports = { windowChrome, windowSize, SHADOW_INSET };
