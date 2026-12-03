'use strict';
// Chromium 스위치 SSoT: 시작 전에만 유효한 스위치(표시 서버)와 실행 중 넣어도 되는 스위치(렌더러 프로세스 모델)를 나눠 적용한다.

// 렌더러 프로세스 모델: 모든 창이 같은 출처라 process-per-site로 렌더러 하나를 함께 쓴다.
// 창마다 렌더러가 하나씩 늘던 메모리를 상수로 묶는다. 렌더러가 죽으면 모든 창이 함께 다시 불러와야 하나, 데이터는 엔진 프로세스가 지킨다.
// renderer-process-limit은 BrowserWindow마다 새 BrowsingInstance가 생겨 재사용되지 않았다(e2e로 확인).
const PROCESS_MODEL_SWITCHES = [['process-per-site', '']];

function hasFlag(argv, key) {
  const flag = `--${key}`;
  return argv.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

/** argv에 사용자가 아직 주지 않은 스위치만 남긴다. 사용자가 준 값은 존중한다. */
function missingSwitches(switches, argv) {
  return switches.filter(([key]) => !hasFlag(argv, key));
}

/** 스위치를 명령줄 인자로 바꾼다. 시작 전용 스위치는 실행기(개발 스크립트)나 main 재실행이 붙인다. */
function toArgs(switches) {
  return switches.map(([key, value]) => (value ? `--${key}=${value}` : `--${key}`));
}

/** 실행 중 넣어도 되는 스위치를 app.whenReady 전에 적용한다. */
function applySwitches(commandLine, switches, argv) {
  for (const [key, value] of missingSwitches(switches, argv)) commandLine.appendSwitch(key, value);
}

module.exports = { missingSwitches, toArgs, applySwitches, PROCESS_MODEL_SWITCHES };
