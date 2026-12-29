# C4 · 화면 코드 탐색

| 관심사 | 탐색 키 |
|---|---|
| 창과 상태 연결 | `App`, `useMemoivy`, `DesktopBridge` |
| 첫 그리기·화면별 코드 | `prepareOpening`, `SCREENS`, `WindowShell` (PERF-003) |
| 창 상태 구독·제목 줄 | `useWindowState`, `WindowHeader` (UI-001) |
| 버튼에 붙는 메뉴 | `AnchoredMenu` → `useMenu`, `menu.css` (UI-001) |
| 공통 펼침 제어 | `useCollapsible`, `Disclosure` (UI-001) |
| 화면 문구·언어 | `t`, `frontend/shared/i18n`의 `ko.ts`·`en.ts` (UI-003) |
| 본문 편집·미리보기 | `Editor`, `MarkdownSurface` |
| 캔버스 | 웹 캔버스 코드 탐색 |

공유 경계는 `check:deps`, UI 계약은 UI-001, 실행 절차는 OPS-004를 따른다.
