# C4 Code · 웹 캔버스 탐색

핵심 도메인 예외(RULE-OPS)로 묶음 구조와 의존 방향만 적는다. 심볼은 각 묶음 진입점에서 검색한다.

`frontend/features/canvas`는 네 묶음이다. 의존은 조립 → 조작 → 모델 한 방향이며(`check:deps`), 화면 부품은 렌더링과 부품 내부 조작만 맡는다.

| 묶음 | 경로 · 진입점 | 맡는 일 |
|---|---|---|
| 조립 | `Canvas`, state의 `useCanvasLayout` | 범위·선택·카메라·명령·포인터를 연결하고 카드 배치를 한곳에서 계산한다. |
| 조작 | `interaction/` camera·input·commands·state | 카메라(`useCanvasCamera` 단일 진입점), 포인터·키보드, 명령·이력, 화면 상태 |
| 순수 모델 | `model/` `align`·`motion`·`wheel`·`touchpad`·links | 카드 기하·저장 좌표(`desktop/canvas_bounds.json` 공유), 카메라 물리(감각 프리셋 glide·follow), 시작·크기 변경·기억 화면 규칙(`view`), 휠 입력 해석·터치패드 다듬기, 연결선 그래프·경로 |
| 화면 부품 | `parts/` `CanvasWorld`, inspector | 카드·연결선 그리기, 인스펙터·독·메뉴 |

동작 계약은 CANVAS-001~005에서, 실행·검증 절차는 OPS-004에서 찾는다.
