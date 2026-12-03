# C4 · 데스크톱 통합 코드 탐색

| 관심사 | 탐색 키 |
|---|---|
| 창 수명과 엔진 실행 | `desktop/main.cjs`의 `createWindow`·`requestWindowClose`·`launchEngine`·`doQuit` |
| 창 역할·홈 교체·목록 복귀 규칙 | `desktop/window_policy.cjs`의 `roleOf`·`homeToReplace`·`shouldShowLibrary` (NOTE-001) |
| Chromium 시작 스위치(표시 서버·렌더러 공유) | `desktop/chromium_switches.cjs`의 `launchArgs`·`missingLaunchArgs`·`applySwitches` (NOTE-001) |
| 표시 서버·창 고정 수준 | `desktop/display_server.cjs`의 `displayServer`·`PIN_LEVEL` (NOTE-001) |
| 앱 경계 | `preload.cjs`, `ipc_validation.cjs`, `EngineTransport`, `external_links.cjs`; 엔진 오류 code·snapshot 복원은 `frontend/shared/desktop_errors.ts` |
| 화면 자산 | `frontend/shared/assets/icons`, `Icon`, 화면별 CSS와 공통 `tokens.css` |
| Linux 설치 | `integration/install.sh`, `launcher.c`, 데스크톱 파일 |

설치·갱신은 OPS-001, 창과 아이콘은 UI-001·UI-002를 따른다.
