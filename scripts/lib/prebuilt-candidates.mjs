// 미리 만든 출시 후보(SSoT): 출시 PR이 열려 있는 동안 dev에서 빌드한 설치본 중 어느 실행의 것을 출시에 그대로 쓸 수 있는가(OPS-005).
// 산출물 이름은 release-candidates.yml이 실제로 체크아웃한 커밋으로 남긴다(테스트로 확인).
export const CANDIDATE_WORKFLOW = '.github/workflows/release-candidates.yml';
export const CANDIDATE_TARGETS = ['windows', 'snap'];

/**
 * 두 대상이 모두 남아 있는 성공한 후보 실행의 id. 없으면 null이고 출시가 새로 빌드한다.
 * 외부 PR도 같은 이름의 산출물을 올릴 수 있어, 쓰기 권한이 있어야 시작되는 수동 실행만 믿는다.
 */
export function findPrebuiltRun({ runs, artifacts, sha }) {
  const has = (run, target) => artifacts.some((item) => item.name === `${target}-${sha}` && !item.expired && item.workflow_run?.id === run.id);
  return runs.find((run) => run.path === CANDIDATE_WORKFLOW && run.event === 'workflow_dispatch' && run.conclusion === 'success'
    && CANDIDATE_TARGETS.every((target) => has(run, target)))?.id ?? null;
}
