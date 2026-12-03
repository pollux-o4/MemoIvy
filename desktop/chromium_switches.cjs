'use strict';
// Chromium 시작 스위치 SSoT: 관심사별 정책(표시 서버·렌더러 프로세스 모델)이 낸 스위치를 모아 한 번에 적용한다.
const { displayServer } = require('./display_server.cjs');

// 렌더러 프로세스 모델: 모든 창이 같은 출처라 process-per-site로 렌더러 하나를 함께 쓴다.
// 창마다 렌더러가 하나씩 늘던 메모리를 상수로 묶는다. 렌더러가 죽으면 모든 창이 함께 다시 불러와야 하나, 데이터는 엔진 프로세스가 지킨다.
// renderer-process-limit은 BrowserWindow마다 새 BrowsingInstance가 생겨 재사용되지 않았다(e2e로 확인).
const PROCESS_MODEL_SWITCHES = [['process-per-site', '']];

function chromiumSwitches(platform, env) {
  return [...displayServer(platform, env).switches, ...PROCESS_MODEL_SWITCHES];
}

/** app.whenReady 전에 호출한다. 사용자가 명령줄(argv)로 직접 준 스위치만 존중한다.
 * Electron은 Wayland 세션에서 ozone-platform=wayland를 스스로 채우므로 hasSwitch로는 사용자 지정을 구분할 수 없다. */
function applySwitches(commandLine, switches, argv) {
  for (const [key, value] of switches) {
    const flag = `--${key}`;
    if (!argv.some((arg) => arg === flag || arg.startsWith(`${flag}=`))) commandLine.appendSwitch(key, value);
  }
}

module.exports = { chromiumSwitches, applySwitches, PROCESS_MODEL_SWITCHES };
