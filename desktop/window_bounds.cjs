'use strict';
// 창 위치·크기 정책 SSoT: 고정 창 이동 시 원래 위치와 크기를 보존하고, Wayland(xdg-shell)의 가짜 좌표(0, 0)로 인한 좌상단 쏠림을 막는다.

/**
 * BrowserWindow에서 현재 영역을 읽는다. getBounds가 없는 대역(테스트)은 getSize로 물러난다.
 * @returns {{ x?: number, y?: number, width: number, height: number }}
 */
function boundsOf(win) {
  if (typeof win.getBounds === 'function') {
    const { x, y, width, height } = win.getBounds();
    return { x, y, width, height };
  }
  const [width, height] = win.getSize();
  return { width, height };
}

/**
 * OS가 알려 준 실제 화면 좌표인지 판정한다.
 * Wayland(xdg-shell)는 클라이언트에 전역 좌표를 숨겨 (0, 0)을 돌려주므로, 이를 그대로 넘기면 창이 화면 좌상단으로 튄다.
 */
function hasKnownPosition(bounds) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return false;
  return bounds.x !== 0 || bounds.y !== 0;
}

/**
 * 이동 시 현재 영역과 이전에 기억한 고정 위치를 합친다.
 * 현재 영역에 유효 좌표가 있으면 그대로 쓰고, Wayland처럼 좌표가 없으면 기억해 둔 고정 위치(x, y)를 복원한다.
 */
function mergeMigrationBounds(current, remembered) {
  if (!current) return remembered;
  if (hasKnownPosition(current) || !hasKnownPosition(remembered)) return current;
  return { x: remembered.x, y: remembered.y, width: current.width, height: current.height };
}

/** BrowserWindow 생성 옵션(width, height, 유효 시 x, y)으로 변환한다. 최소 크기를 보장한다. */
function boundsToWindowOptions(bounds, minSize) {
  if (!bounds) return {};
  const width = Math.max(Math.round(bounds.width), minSize.minWidth);
  const height = Math.max(Math.round(bounds.height), minSize.minHeight);
  if (!hasKnownPosition(bounds)) return { width, height };
  return { x: Math.round(bounds.x), y: Math.round(bounds.y), width, height };
}

module.exports = { boundsOf, hasKnownPosition, mergeMigrationBounds, boundsToWindowOptions };
