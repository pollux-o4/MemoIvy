'use strict';

/**
 * 창 펼침(최대화·전체 화면) 규칙 SSoT. 렌더러는 둘을 하나의 maximized로 받으므로 판정과 되돌리기가 같은 범위를 다뤄야 한다.
 */
function isExpanded(win) {
  return win.isMaximized() || win.isFullScreen();
}

function toggleExpanded(win) {
  if (!isExpanded(win)) { win.maximize(); return; }
  // 전체 화면이 최대화 위에 겹치면 먼저 전체 화면만 푼다.
  if (win.isFullScreen()) win.setFullScreen(false);
  else win.unmaximize();
}

module.exports = { isExpanded, toggleExpanded };
