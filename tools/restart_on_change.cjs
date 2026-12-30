'use strict';
// 실행 중인 Electron 본체는 옛 코드인데 나중에 뜨는 고정 창 호스트는 새 코드를 읽으면 둘이 어긋난다(고정할 때 자리를 잃은 실제 원인).
// 데스크톱 코드가 바뀌면 본체를 정상 종료(초안 저장)한 뒤 다시 띄워 항상 한 버전만 실행한다.

const fs = require('node:fs');

/** 여러 파일이 잇따라 저장될 때 한 번만 다시 띄우도록 기다리는 시간. */
const SETTLE_MS = 1000;
const isDesktopSource = (name) => /\.(cjs|json)$/.test(name) && !name.endsWith('.test.cjs');

/**
 * @param launch () => ChildProcess  본체를 띄운다.
 * @param onExit (code) => void  다시 띄우려고 끝낸 것이 아닌 종료.
 */
function restartOnChange({ dir, launch, onExit, settleMs = SETTLE_MS }) {
  let child;
  let timer;
  let restarting = false;
  const run = () => {
    restarting = false;
    child = launch();
    child.once('exit', (code) => { if (restarting) run(); else { close(); onExit(code); } });
  };
  const watcher = fs.watch(dir, (_event, name) => {
    if (!name || !isDesktopSource(name)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { restarting = true; child.kill('SIGTERM'); }, settleMs);
  });
  function close() { clearTimeout(timer); restarting = false; watcher.close(); }
  run();
  return { close };
}

module.exports = { restartOnChange };
