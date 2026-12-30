# OPS-003 · 개발 검증

## 원칙

절차와 어긋날 때는 원칙 우선.

- **위험 비례**: 변경에 따른 피해 크기에 맞춘 검증. 데이터 손실·보안 검증은 생략 금지.
- **한 변경, 한 목적**: 기능과 검증 기반(테스트 도구·CI)의 변경 분리. 기능 병합을 막는 결함에 한해 최소 수정 허용.
- **중복 검증 금지**: 같은 코드·같은 환경의 재검사 금지. 운영체제별 차이는 CI에서 확인.
- **변경분 중심 실행**: 변경량에 비례하는 실행 시간. 속도를 위한 신뢰도 저하 금지.
  - 증분: 변경의 영향을 받는 대상만 실행. 영향 범위가 불분명하면 전체 실행.
  - 캐시: 결과에 영향을 주는 모든 입력(소스·도구 버전·환경)을 키에 포함. 캐시 유무와 관계없이 같은 결과 보장.
  - 병렬: 데이터·화면·포트가 분리된 작업만 동시 실행. 공용 준비물은 사전에 한 번 생성. 분리할 수 없으면 순차 실행.
- **근거 있는 재시도**: 새로운 원인을 확인한 경우에만 재시도. 근거가 없거나 검증이 본 작업보다 커지면 중단 후 사용자 판단 요청.

## 절차

### 검사 선택

- 변경 영역별 검사: `mise tasks`와 OPS-004 참조. 엔진은 `mise run test:engine`, 데스크톱 통신은 `mise run test:desktop`, 화면 규칙은 `mise run test:web`.
- 타입·정적 검사: `npm run typecheck`, `mise run check:web`. 배포 번들 확인은 `npm run build:web`(웹), `npm run build:storybook`(Storybook).
- 화면 상호작용·접근성: `mise run test:stories`.
- Electron 창·저장 복원: `mise run test:e2e`. 합성 데이터와 가상 X 화면 사용.
- 변경에 영향받는 e2e: `mise run test:affected`. 규칙은 `scripts/lib/e2e-impact.mjs`에서 일괄 관리하고, 규칙에 없는 파일은 전체 실행.
- 캔버스 프레임·메모리: OPS-004의 PERF 검사. 실제 GPU·Wayland 결과와 헤드리스 결과는 구분하여 기록.
- 배포 전 이력 검사: `mise run check:secrets`.

### 로컬 관문

- 푸시 전(자동): pre-push 훅이 정적·단위·비밀정보 검사와 변경에 영향받는 e2e를 실행.
- 출시 전: `mise run gate`로 e2e·스토리·메모리까지 전체 실행. `-- --publish`는 통과 결과를 GitHub 커밋 상태로 기록.
- 검사 목록: `.mise.toml`의 `verify`·`gate:push`·`gate:full` 의존 목록에서만 관리. 동시에 실행하고 하나가 실패하면 나머지를 중단.
- 동시 실행 수: `scripts/lib/worker-budget.mjs`에서 일괄 관리.
- 절대 시간을 재는 `test:perf`·`test:startup`은 다른 검사와 동시에 돌리면 결과가 흔들리므로 관문에서 제외. 관련 코드 변경 시 단독 실행.
- 측정(2026-12-29, Core Ultra 5 125H 절전 모드): 연속 3회 35~43초, 엔진·화면 소스 변경 뒤 45초. 같은 검사를 차례로 실행하면 약 104초.

```gherkin
Scenario: 통과한 코드는 다시 검사하지 않는다
  Given 전체 관문을 통과한 커밋
  When 같은 코드를 푸시한다
  Then 검사를 생략한다

Scenario: 검사하지 않은 코드의 결과는 남기지 않는다
  Given 커밋하지 않은 변경 또는 검사 도중 바뀐 코드
  When 관문을 통과한다
  Then 통과로 기록하지 않고 GitHub에도 남기지 않는다

Scenario: 근거가 부족하면 출시 전에 다시 검사한다
  Given Windows와 로컬 결과 중 하나가 없는 출시 커밋
  When 출시를 시작한다
  Then 클라우드에서 전체를 검사한다

Scenario: 검사하지 못한 e2e는 통과로 보이지 않는다
  Given 검사할 e2e가 있는 변경
  When 엔진 준비가 실패하거나 e2e를 건너뛴다
  Then 필수 체크를 실패로 보고한다
```

검증: `scripts/gate.test.ts`, `scripts/release-ci-gate.test.ts`, `scripts/e2e-impact.test.ts`, `scripts/ci-workflow.test.ts`.

### 테스트 작성

- 시간 예산: `vitest.config.ts`에서 일괄 관리. 기준은 CI 실측 최댓값의 약 2배. 초과 시 멈춤·대기 누락·성능 저하로 보고 수정.
- 명세 연결: e2e 제목은 검증하는 명세 ID로 시작. 명세별 실행은 `mise run test:e2e -- -t <ID>`. `scripts/e2e-contract-ids.test.ts`에서 검사.
- 대기: 앱이 알리는 상태나 화면 결과 기준. 고정 시간 대기는 변화가 없음을 확인할 때만 사용. 카메라는 `settle`로 대기. 데스크톱 단위 테스트의 시간은 가짜 시계 사용(`scripts/fixed-wait.test.ts`에서 검사).
- 모션: e2e는 기본으로 모션 줄이기 적용. 움직임 자체를 검증하면 `launch(dir, { motion: 'full' })`. CI Windows는 `E2E_MOTION=full`, CI Linux는 로컬과 같은 모션 줄이기.
- 파일 배치: `e2e/<영역>_<주제>.e2e.ts`. 파일 단위로 동시에 실행하므로 가장 긴 파일이 전체 시간을 결정.
- 격리: 테스트마다 새 데이터 폴더 사용. 실패한 앱은 `e2e/support/app.ts`에서 종료.
- OS 전용 명령(`pgrep`·`powershell` 등)을 쓰는 e2e: `skipIf`/`runIf`로 해당 OS에 한정. `scripts/e2e-platform-guard.test.ts`에서 검사.

### 병합 관문

- 정적·단위 검증: `mise run verify`로 통일. 로컬 관문과 CI에서 같은 작업 실행. 훅 설치는 `mise run hooks:install`.
- 브라우저 준비: `setup:browsers`에서 Playwright 버전에 맞는 헤드리스 Chromium 자동 설치. 로컬·CI 공용.
- CI(`.github/workflows/ci.yml`): Windows e2e와 비밀정보 검사. 로컬 관문을 거치지 않은 변경은 Linux 검사까지 실행(ADR-0017).
- 클라우드 e2e: Windows는 파일마다 다른 기계에서 동시에 실행하고, Linux는 파일마다 가상 화면을 나눠 기계 두 대에서 실행. 작업 목록은 `scripts/lib/e2e-impact.mjs`의 `cloudJobs`에서 생성하므로 e2e 파일을 추가하면 작업도 함께 추가. 가장 긴 파일이 전체 시간을 결정하므로 길어진 파일은 주제별로 분리.
- 클라우드 준비물: 엔진은 `엔진 준비` 작업에서 한 번 빌드하여 공유하고 입력이 같으면 캐시 사용. e2e 작업은 준비를 먼저 마친 뒤 엔진을 받으므로 두 준비 시간이 겹침. e2e 작업은 `scripts/install-e2e.mjs`로 필요한 패키지만 설치. e2e가 새 패키지를 쓰면 이 파일의 목록에 추가.
- 검사 추가·변경: mise 작업에서만 수정하고 워크플로에서는 호출만 수행. 도구 준비는 `.github/actions/setup`에서 공유.
- e2e 범위: dev에서 마지막으로 통과한 커밋 이후의 변경 기준. 출시 PR이 열려 있거나 기준이 불분명하면 전체 실행. 전체를 통과한 커밋에만 `전체 검사`·`Windows 전체 검사` 체크 기록.
- e2e 실패 시: 실행 요약에 명세 ID·멈춘 위치·재현 명령 표시. 동작 추적(Playwright trace)과 마지막 화면은 `e2e-evidence` 산출물로 업로드. 추적은 `npx playwright show-trace <파일>`로 확인.
- 브랜치·출시 흐름: `decisions/release`의 current ADR, 출시 절차는 OPS-005.

### 의존성 갱신

- Dependabot 주 1회 묶음 PR. CI 통과 후 squash 병합하고 제목은 커밋 규칙(한국어 명사형)에 맞게 수정.
- 봇 커밋 제목 `build(deps…)`는 커밋 규칙 검사에서 제외.
- dev CI 성공 시, 검사에 실패한 봇 PR에 최신 dev를 반영하고 CI 재실행(`dependabot.yml` refresh).
