# ADR-0015 · 브랜치 보호 규칙

- 맥락: ADR-0014의 `dev`·`main` 흐름을 협업자 참여 후에도 유지한다. 개인 저장소 협업자는 쓰기 권한을 받아 규칙 없이는 두 브랜치에 직접 푸시할 수 있다.
- 결정: GitHub ruleset으로 강제한다. 우회 주체는 저장소 관리자 역할 하나로 한정한다.
  - `dev`: PR(squash)로만 병합한다. 필수 상태 체크는 `정적 점검·단위 테스트`, `Electron e2e (ubuntu-24.04)`, `Electron e2e (windows-2025)`, `비밀정보 검사`다. 리뷰 대화 해결을 요구하고 새 푸시는 기존 승인을 무효로 한다. 관리자는 항상 우회한다(직접 커밋, 출시 뒤 `main→dev` 동기화).
  - `main`: 갱신을 금지하고 관리자만 PR(squash)로 우회한다. 출시 병합은 관리자만 하며 직접 푸시는 관리자도 막힌다.
  - 공통: 삭제와 강제 푸시를 금지한다.
- 이유: 동기화는 merge commit이 필요한데 저장소는 squash만 허용하므로 PR로 처리할 수 없다. 관리자 우회가 이 경로를 맡는다. `main`의 필수 상태 체크는 두지 않는다. `dev→main` PR은 CI를 다시 돌리지 않기 때문이다(ADR-0014 검사 위치).
- 결과: 필수 체크 이름은 CI 잡 이름과 같아야 한다. 잡 이름을 바꾸면 ruleset도 함께 바꾼다. 협업자가 생기면 `dev`의 필요 승인 수를 0에서 1로 올린다.
- 대안: 브랜치 보호(classic)(우회 주체를 역할 단위로 나누기 어려움), `dev`도 직접 푸시 허용(협업자 변경이 CI 없이 섞임), `main`에 PR만 요구(협업자도 출시 병합 가능).
- 검증: `gh api repos/pollux-o4/MemoIvy/rules/branches/<브랜치>`로 적용 규칙을, `gh api repos/pollux-o4/MemoIvy/rulesets/<id>`의 `current_user_can_bypass`로 관리자 우회를 확인한다.
