'use strict';
// 시작 이정표 기록(PERF-003). 실행기가 MEMOIVY_STARTUP_TRACE에 실행 시각(epoch ms)을 넣었을 때만 켜지며, 첫 창의 내용이 그려지면 표준 출력에 한 줄로 남긴다.
// 창 관리자는 이 기록을 모른다: Electron 창 이벤트만 듣는다(Observer).
// 기준 시각을 밖에서 받는 이유: Linux의 process.getCreationTime()은 부팅 시각의 초 단위 반올림으로 수백 ms 어긋난다(실측 약 350ms).

const TRACE_PREFIX = '[startup-trace] ';
/** 첫 화면의 내용(불러오는 중 표시가 아닌 실제 화면)이 화면에 올라온 시각. */
const CONTENT_PAINTED = `new Promise((done) => {
  const look = () => (document.querySelector('.library-screen')
    ? requestAnimationFrame(() => setTimeout(() => done(Date.now())))
    : requestAnimationFrame(look));
  look();
})`;

function createStartupTrace({ app, launchedAt, now = Date.now, write = (line) => process.stdout.write(line) }) {
  const startedAt = Number(launchedAt);
  if (!startedAt) return { mark() {} };
  const marks = {};
  const mark = (name, at = now()) => { marks[name] ??= at; };
  app.once('browser-window-created', (_event, win) => {
    mark('window');
    const shown = new Promise((resolve) => win.once('show', () => { mark('shown'); resolve(); }));
    win.once('ready-to-show', () => mark('readyToShow'));
    win.webContents.once('dom-ready', () => {
      mark('domReady');
      void Promise.all([shown, win.webContents.executeJavaScript(CONTENT_PAINTED).then((at) => mark('content', at))])
        .then(() => {
          const elapsed = Object.fromEntries(Object.entries(marks).map(([name, at]) => [name, Math.round(at - startedAt)]));
          write(`${TRACE_PREFIX}${JSON.stringify({ ...elapsed, usable: Math.max(elapsed.shown, elapsed.content) })}\n`);
        }).catch(() => undefined);
    });
  });
  return { mark };
}

module.exports = { createStartupTrace };
