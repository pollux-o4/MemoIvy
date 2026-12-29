'use strict';
// 창 가림막: 다른 프로세스에서 옮겨 온 창이 완성된 모습으로 한 번에 나타나게 한다.
// 창은 투명한 채로 떠서 불러오기 화면과 데스크톱 열기 애니메이션이 보이지 않고, 둘 다 끝나면 내용을 드러낸다. 그동안은 밑에 있는 원래 창이 보인다.

const { setTimeout: delay } = require('node:timers/promises');

/** 데스크톱 창 열기 애니메이션을 넘기는 시간. GNOME은 첫 화면을 받은 뒤 150ms 동안 움직여 200ms로는 끝자락이 보였다(실측). */
const OPEN_ANIMATION_MS = 300;
/** 불러오기가 멈춰도 보이지 않는 창이 남지 않게 이 시간 뒤에는 그대로 드러낸다. */
const READY_LIMIT_MS = 3_000;
/** 0이면 Chromium이 내용을 미리 그려 두지 않아 드러낸 뒤 약 130ms 동안 빈 창이 된다(GNOME 실측). 0.001은 화면에서 0과 같다. */
const VEILED = '0.001';
const setOpacity = (value) => `document.documentElement.style.opacity = '${value}'; undefined`;
/** 덮은 화면이 그려진 뒤에 창을 띄워야 불러오기 화면이 첫 장면으로 나오지 않는다. */
const COVER = `${setOpacity(VEILED)}; new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); })`;
/** 렌더러 약속: 화면이 준비되면 aria-busy가 false다(App.tsx). */
const CONTENT_READY = `new Promise((resolve) => {
  const ready = () => document.querySelector('.app-root[aria-busy="false"]') !== null;
  if (ready()) { resolve(); return; }
  const observer = new MutationObserver(() => { if (ready()) { observer.disconnect(); resolve(); } });
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
})`;

/** 페이지를 불러오기 시작한 직후 부른다. drawn이 끝난 뒤 창을 띄우고, 띄운 뒤 lift로 드러낸다. */
function veil(contents) {
  const drawn = new Promise((resolve, reject) => {
    contents.once('dom-ready', () => { contents.mainFrame.executeJavaScript(COVER).then(resolve, reject); });
  });
  drawn.catch(() => undefined); // 불러오는 중 창이 닫히면 거부된다. 결과는 기다리는 쪽이 처리한다
  return {
    drawn,
    async lift() {
      await Promise.all([Promise.race([contents.executeJavaScript(CONTENT_READY), delay(READY_LIMIT_MS)]), delay(OPEN_ANIMATION_MS)]);
      await contents.executeJavaScript(setOpacity(''));
      // 캡처는 드러낸 화면이 합성된 뒤에 끝난다. 그 전에 돌아가면 원래 창이 먼저 닫힌다.
      await contents.capturePage();
    },
  };
}

module.exports = { veil };
