// 출시 근거(SSoT): 어떤 통과 기록이 있으면 출시 커밋을 다시 검사하지 않아도 되는가(OPS-003·OPS-005).
// 이름은 ci.yml의 작업 이름·gate.mjs가 남기는 커밋 상태와 같아야 한다(테스트로 확인).
export const CLOUD_FULL_CHECK = '전체 검사';
export const WINDOWS_FULL_CHECK = 'Windows 전체 검사';
export const LOCAL_FULL_STATUS = '로컬 전체 검사';

/**
 * 클라우드가 모두 검사했거나, 클라우드 Windows와 로컬 Linux 검사가 둘 다 통과했으면 충분하다.
 * 로컬 결과는 저장소 소유자가 남긴 것만 믿는다. statuses는 최신이 앞이라 이름이 같으면 첫 기록만 본다.
 */
export function hasFullEvidence({ checkRuns, statuses, owner }) {
  const passed = (name) => checkRuns.some((run) => run.name === name && run.app?.slug === 'github-actions' && run.conclusion === 'success');
  const local = statuses.find((status) => status.context === LOCAL_FULL_STATUS);
  return passed(CLOUD_FULL_CHECK) || (passed(WINDOWS_FULL_CHECK) && local?.state === 'success' && local.creator?.login === owner);
}
