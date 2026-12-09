# OPS-003 · 개발 검증

- 변경한 영역은 `mise tasks`와 OPS-004에서 대응 검사를 찾는다. 엔진은 `mise run test:engine`, 데스크톱 통신은 `mise run test:desktop`, 화면 규칙은 `mise run test:web`을 사용한다.
- 테스트 시간 예산은 `vitest.config.ts` 한 곳이다(테스트당 단위 5초, e2e 30초, CI 실측 최댓값의 약 2배). 넘기면 멈춤·대기 누락·성능 퇴행으로 보고 고친다.
- 타입·정적 검사는 `npm run typecheck`와 `mise run check:web`을 사용한다. 웹과 Storybook 배포 번들은 각각 `npm run build:web`, `npm run build:storybook`으로 확인한다.
- 화면 상호작용과 접근성은 `mise run test:stories`, 실제 Electron 창과 저장 복원은 `mise run test:e2e`로 확인한다. Electron 검사는 합성 데이터와 가상 X 화면을 사용한다.
- 캔버스 프레임·메모리 변화 판단은 OPS-004의 PERF 검사를 사용한다. 실제 GPU·Wayland 결과와 헤드리스 결과는 구별해 기록한다.
- 배포 전 이력 검사는 `mise run check:secrets`를 사용한다. 커밋·푸시 훅 설치는 `mise run hooks:install`이다.
- 병합 관문 정적·단위 검증은 `mise run verify` 하나다. CI 정적 점검과 pre-push 훅이 같은 작업을 실행해 dev가 깨진 채 올라가지 않는다. pre-push는 통과한 트리 해시를 기록해(최근 50개) 같은 트리를 다시 검사하지 않는다. 로컬에 없을 수 있는 보조 도구(`cargo-machete`)는 CI에서만 필수다. 브라우저가 필요한 테스트 작업은 `setup:browsers`(Playwright 버전에 맞춘 헤드리스 Chromium, CI 준비와 공용)에 의존해 자동으로 준비된다.
- OS 전용 명령(`pgrep`·`powershell` 등)을 쓰는 e2e는 `skipIf`/`runIf`로 그 OS에 한정한다. `scripts/e2e-platform-guard.test.ts`가 단위 테스트에서 검사한다.
- CI(`.github/workflows/ci.yml`)는 `dev`·`main` 푸시와 PR마다 위 mise 작업을 그대로 실행한다: 정적 점검·단위 테스트, Linux·Windows Electron e2e, 비밀정보 검사. 검사 추가·변경은 mise 작업에 하고 워크플로는 호출만 한다. 도구 준비는 `.github/actions/setup` 하나를 공유한다. e2e 실패 시 화면 캡처를 산출물로 올린다.
- 의존성 갱신은 Dependabot이 주 1회 묶음 PR로 올리고, CI 통과 후 squash로 병합하며 제목은 커밋 규칙(한국어 명사형)으로 다시 적는다. 봇 커밋 제목 `build(deps…)`는 커밋 규칙 검사에서 제외한다. dev CI가 성공하면 검사에 실패한 봇 PR에 최신 dev를 반영하고 CI를 다시 돌린다(`dependabot.yml` refresh). 릴리스 흐름은 OPS-005.
- 브랜치·출시 흐름: `decisions/release`의 current ADR.
