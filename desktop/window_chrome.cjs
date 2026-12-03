'use strict';

/**
 * 창 프레임 정책 SSoT(Strategy). 창 관리자는 플랫폼을 판정하지 않고 고른 프레임 하나만 적용한다.
 * - 투명 프레임(Linux): GTK CSD처럼 둥근 모서리와 그림자를 렌더러가 그린다. 시스템 그림자가 없어 창 둘레
 *   SHADOW_INSET 여백에 그림자를 그린다(app.css --memoivy-frame-inset과 같은 값, 단위 테스트로 고정).
 * - 불투명 프레임(Windows·macOS): 투명 프레임 없는 창은 Aero Snap(Win+화살표)·최대화에서 빠지므로 불투명 창을 쓴다.
 * 렌더러는 DesktopBridge.onWindowState의 rounded로 프레임 종류를 받는다.
 */
const SHADOW_INSET = 12;
const TRANSPARENT = '#00000000';

function padded(size, pad) {
  return { width: size.width + pad, height: size.height + pad, minWidth: size.minWidth + pad, minHeight: size.minHeight + pad };
}

const transparentFrame = Object.freeze({
  rounded: true,
  /** 콘텐츠 크기는 플랫폼과 같게 두고 그림자 여백만큼 창을 키운다. */
  options: (size) => ({ ...padded(size, SHADOW_INSET * 2), transparent: true, backgroundColor: TRANSPARENT }),
  // 렌더러를 공유(process-per-site)하는 두 번째 창부터 투명 영역이 검게 칠해진다(Linux X11·XWayland 실측). 표시 후 다시 지정하면 투명해진다.
  afterShow: (win) => win.setBackgroundColor(TRANSPARENT),
});

const opaqueFrame = Object.freeze({
  rounded: false,
  options: (size, dark = false) => ({ ...size, transparent: false, backgroundColor: dark ? '#242424' : '#f5f5f5' }),
  afterShow: () => {},
});

/** 플랫폼별 프레임을 고른다. 프로세스당 한 번 고르고 창 관리자에 주입한다. */
function windowFrame(platform) {
  return platform === 'linux' ? transparentFrame : opaqueFrame;
}

module.exports = { windowFrame, SHADOW_INSET };
