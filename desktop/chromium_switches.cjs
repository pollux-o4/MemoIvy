'use strict';
// Chromium 스위치 SSoT: 시작 전에만 유효한 스위치(표시 서버)와 실행 중 넣어도 되는 스위치(렌더러 프로세스 모델)를 나눠 적용한다.
const { displayServer } = require('./display_server.cjs');

// 렌더러 프로세스 모델: 모든 창이 같은 출처라 process-per-site로 렌더러 하나를 함께 쓴다.
// 창마다 렌더러가 하나씩 늘던 메모리를 상수로 묶는다. 렌더러가 죽으면 모든 창이 함께 다시 불러와야 하나, 데이터는 엔진 프로세스가 지킨다.
// renderer-process-limit은 BrowserWindow마다 새 BrowsingInstance가 생겨 재사용되지 않았다(e2e로 확인).
const PROCESS_MODEL_SWITCHES = [['process-per-site', '']];

function hasFlag(argv, key) {
  const flag = `--${key}`;
  return argv.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

function toArg([key, value]) {
  return value ? `--${key}=${value}` : `--${key}`;
}

/** 시작 스위치를 명령줄 인자로 낸다. 앱을 띄우는 실행기(개발 스크립트·e2e)가 그대로 붙인다. */
function launchArgs(platform, env) {
  return displayServer(platform, env).launchSwitches.map(toArg);
}

/** 현재 argv에 빠진 시작 스위치. 비어 있지 않으면 main이 이 인자를 붙여 재실행한다. 사용자가 준 값은 존중한다. */
function missingLaunchArgs(platform, env, argv) {
  return displayServer(platform, env).launchSwitches.filter(([key]) => !hasFlag(argv, key)).map(toArg);
}

/** app.whenReady 전에 호출한다. 사용자가 명령줄(argv)로 직접 준 스위치만 존중한다. */
function applySwitches(commandLine, switches, argv) {
  for (const [key, value] of switches) {
    if (!hasFlag(argv, key)) commandLine.appendSwitch(key, value);
  }
}

module.exports = { launchArgs, missingLaunchArgs, applySwitches, PROCESS_MODEL_SWITCHES };
