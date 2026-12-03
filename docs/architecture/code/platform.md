# C4 · 데스크톱 통합 코드 탐색

| 관심사 | 탐색 키 |
|---|---|
| 창 수명·엔진 실행 | `desktop/main.cjs`, `window_manager.cjs` |
| 창 역할·목록 복귀 규칙 | `desktop/window_policy.cjs` (NOTE-001) |
| 실행 환경·시작 스위치 | `desktop/display_server.cjs` → `chromium_switches.cjs` (NOTE-001) |
| 앱 경계 | `desktop/preload.cjs`·`ipc_validation.cjs`, `frontend/shared/desktop_errors.ts` |

설치·갱신은 OPS-001, 창과 아이콘은 UI-001·UI-002를 따른다.
