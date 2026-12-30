# C4 · 데스크톱 통합 코드 탐색

| 관심사 | 탐색 키 |
|---|---|
| 프로세스 역할·조합 | `desktop/main.cjs` → `app_context.cjs` (주 프로세스 / 메모 창 호스트) |
| 시작 순서·기록 | `desktop/main.cjs` → `startup_trace.cjs`, `memoivy:opening` (PERF-003) |
| Snap 실행본 준비·실행기 | `snap/hooks` → `snap/local/unpack-runtime`, `snap/local/launch` (ADR-0016) |
| 창 수명·엔진 실행 | `desktop/window_manager.cjs`, `engine_runtime.cjs`, `engine_requests.cjs` |
| 메모 창 자리·크기·고정 기억 | `desktop/window_layout.cjs` (NOTE-001) |
| 메모 창 호스트 (Wayland) | `desktop/note_hosting.cjs` → `pin_host_client.cjs` → `peer_channel.cjs` ↔ `pin_host_role.cjs` → `remote_engine.cjs`, `touchpad_inertia.cjs` (NOTE-001) |
| 최대화·전체 화면 규칙 | `desktop/window_expansion.cjs` (UI-001) |
| 창 역할·목록 복귀 규칙 | `desktop/window_policy.cjs` (NOTE-001) |
| 실행 환경·시작 스위치 | `desktop/display_server.cjs` → `chromium_switches.cjs` (NOTE-001) |
| 앱 경계 | `desktop/preload.cjs`·`ipc_validation.cjs`, `frontend/shared/desktop_errors.ts` |

설치·갱신은 OPS-001, 창과 아이콘은 UI-001·UI-002를 따른다.
