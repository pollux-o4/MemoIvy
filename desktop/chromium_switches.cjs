'use strict';
// Chromium 스위치 SSoT: 시작 전에만 유효한 스위치(표시 서버)와 실행 중 넣어도 되는 스위치(프로세스 모델)를 나눠 적용한다.

// 렌더러 프로세스 모델: 모든 창이 같은 출처라 process-per-site로 렌더러 하나를 함께 쓴다.
// 창마다 렌더러가 하나씩 늘던 메모리를 상수로 묶는다. 렌더러가 죽으면 모든 창이 함께 다시 불러와야 하나, 데이터는 엔진 프로세스가 지킨다.
// renderer-process-limit은 BrowserWindow마다 새 BrowsingInstance가 생겨 재사용되지 않았다(e2e로 확인).
// 네트워크 서비스: 앱은 로컬 렌더러만 불러 네트워크가 거의 없으므로 별도 유틸리티 프로세스 대신 메인 프로세스에서 돌린다(창 4개 기준 PSS 304→286MB 실측).
// in-process-gpu는 약 5MB 절감에 그치고 GPU 장애가 메인을 함께 죽여 쓰지 않는다.
// Wayland 색 관리: 켜 두면 같은 색이 XWayland 메모 창과 1~2% 다르게 보여 목록과 메모의 색이 어긋난다(GNOME 실측 #413d2c ↔ #3f3a28). 끄면 두 창 모두 디자인 토큰 색 그대로다.
const PROCESS_MODEL_SWITCHES = [['process-per-site', ''], ['enable-features', 'NetworkServiceInProcess2'], ['disable-features', 'WaylandWpColorManagerV1']];
// 자식 Electron 프로세스(메모 창 호스트)가 주 프로세스와 같은 실행 환경(Snap 등)에서 뜨도록 넘기는 스위치.
const HOST_INHERITED_SWITCHES = ['no-sandbox'];

function hasFlag(argv, key) {
  const flag = `--${key}`;
  return argv.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

/** argv에 있는 스위치만 골라 명령줄 인자로 반환한다. */
function forwardedArgs(keys, argv) {
  return keys.filter((key) => hasFlag(argv, key)).map((key) => `--${key}`);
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

module.exports = { missingSwitches, toArgs, applySwitches, forwardedArgs, PROCESS_MODEL_SWITCHES, HOST_INHERITED_SWITCHES };
