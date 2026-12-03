'use strict';
// Chromium 시작 스위치 SSoT: 관심사별 정책(표시 서버 등)이 낸 스위치를 모아 한 번에 적용한다.
const { displayServer } = require('./display_server.cjs');


function chromiumSwitches(platform, env) {
  return [...displayServer(platform, env).switches];
}

/** app.whenReady 전에 호출한다. 사용자가 명령줄(argv)로 직접 준 스위치만 존중한다.
 * Electron은 Wayland 세션에서 ozone-platform=wayland를 스스로 채우므로 hasSwitch로는 사용자 지정을 구분할 수 없다. */
function applySwitches(commandLine, switches, argv) {
  for (const [key, value] of switches) {
    const flag = `--${key}`;
    if (!argv.some((arg) => arg === flag || arg.startsWith(`${flag}=`))) commandLine.appendSwitch(key, value);
  }
}

module.exports = { chromiumSwitches, applySwitches };
