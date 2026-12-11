#!/usr/bin/env node
// 출시 검사 관문(OPS-005): main 출시 커밋과 같은 코드(트리)가 병합 PR 마지막 커밋의 dev 푸시 CI를 이미 통과했으면 검사를 다시 돌리지 않는다.
// dev→main PR은 같은 커밋을 다시 검사하지 않아(ci.yml) pull_request 실행은 작업을 건너뛴 채 성공으로 남으므로 근거로 쓰지 않는다.
// dev 푸시는 변경에 영향받는 e2e만 돌릴 수 있어, 전체를 통과한 커밋에만 남는 '전체 검사' 체크를 근거로 쓴다(OPS-003).
// 확인할 수 없으면 passed=false를 내고, 출시 워크플로가 CI 전체를 다시 실행한다(실패 시 안전 쪽).
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ensurePrHead, gh, mergedReleasePr } from './lib/release-pr.mjs';

/** ci.yml의 full 작업 이름과 같아야 한다(테스트로 확인). */
export const FULL_CHECK = '전체 검사';

/** 판단 규칙만 담는다. 입력은 GitHub·git에서 읽은 값이다. */
export function decideGate({ releaseTree, pr, prHeadTree, checkRuns }) {
  if (!pr) return { passed: false, reason: '출시 커밋에 연결된 병합 PR이 없다' };
  if (prHeadTree !== releaseTree) return { passed: false, reason: `PR #${pr.number} 마지막 커밋과 출시 커밋의 코드가 다르다` };
  const ok = checkRuns.some((run) => run.name === FULL_CHECK && run.app?.slug === 'github-actions' && run.conclusion === 'success');
  if (!ok) return { passed: false, reason: `PR #${pr.number} 마지막 커밋에 성공한 ${FULL_CHECK}가 없다` };
  return { passed: true, reason: `PR #${pr.number}에서 같은 코드가 CI를 통과했다` };
}

function tree(rev) {
  try {
    return execFileSync('git', ['rev-parse', `${rev}^{tree}`], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const sha = process.env.GITHUB_SHA;
  const pr = mergedReleasePr(repo, sha);
  const headSha = pr?.head.sha;
  if (pr) ensurePrHead(pr);
  const decision = decideGate({
    releaseTree: tree(sha),
    pr,
    prHeadTree: headSha ? tree(headSha) : null,
    checkRuns: headSha ? gh(`repos/${repo}/commits/${headSha}/check-runs?check_name=${encodeURIComponent(FULL_CHECK)}&per_page=100`).check_runs : [],
  });
  console.log(`${decision.passed ? '통과 확인' : 'CI 재실행'}: ${decision.reason}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `passed=${decision.passed}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
