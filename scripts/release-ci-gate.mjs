#!/usr/bin/env node
// 출시 검사 관문(OPS-005): main 출시 커밋과 같은 코드(트리)가 병합 PR 마지막 커밋의 dev 푸시 CI를 이미 통과했으면 검사를 다시 돌리지 않는다.
// dev→main PR은 같은 커밋을 다시 검사하지 않아(ci.yml) pull_request 실행은 작업을 건너뛴 채 성공으로 남으므로 근거로 쓰지 않는다.
// dev 푸시는 변경에 영향받는 e2e만 돌릴 수 있어, 전체를 통과한 커밋에만 남는 기록을 근거로 쓴다(lib/release-evidence.mjs, OPS-003).
// 같은 코드로 미리 만든 설치본이 있으면 그 실행 id(prebuilt)도 함께 내, 출시가 다시 빌드하지 않게 한다.
// 확인할 수 없으면 passed=false를 내고, 출시 워크플로가 CI 전체를 다시 실행한다(실패 시 안전 쪽).
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CANDIDATE_TARGETS, findPrebuiltRun } from './lib/prebuilt-candidates.mjs';
import { hasFullEvidence } from './lib/release-evidence.mjs';
import { ensurePrHead, gh, mergedReleasePr } from './lib/release-pr.mjs';

/** 판단 규칙만 담는다. 입력은 GitHub·git에서 읽은 값이다. */
export function decideGate({ releaseTree, pr, prHeadTree, evidence }) {
  if (!pr) return { passed: false, reason: '출시 커밋에 연결된 병합 PR이 없다' };
  if (prHeadTree !== releaseTree) return { passed: false, reason: `PR #${pr.number} 마지막 커밋과 출시 커밋의 코드가 다르다` };
  if (!hasFullEvidence(evidence)) return { passed: false, reason: `PR #${pr.number} 마지막 커밋에 전체 검사를 통과한 기록이 없다` };
  return { passed: true, reason: `PR #${pr.number}에서 같은 코드가 전체 검사를 통과했다` };
}

function tree(rev) {
  try {
    return execFileSync('git', ['rev-parse', `${rev}^{tree}`], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function readEvidence(repo, sha) {
  return {
    checkRuns: gh(`repos/${repo}/commits/${sha}/check-runs?per_page=100`).check_runs,
    statuses: gh(`repos/${repo}/commits/${sha}/statuses?per_page=100`),
    owner: repo.split('/')[0],
  };
}

/** 조회에 실패하면 새로 빌드하면 되므로 출시를 막지 않는다. */
function readPrebuilt(repo, sha) {
  try {
    const { workflow_runs: runs } = gh(`repos/${repo}/actions/workflows/release-candidates.yml/runs?head_sha=${sha}&per_page=50`);
    const artifacts = CANDIDATE_TARGETS.flatMap((target) => gh(`repos/${repo}/actions/artifacts?name=${target}-${sha}&per_page=50`).artifacts);
    return findPrebuiltRun({ runs, artifacts, sha });
  } catch (error) {
    console.warn(`미리 만든 설치본을 확인하지 못했다: ${error.message}`);
    return null;
  }
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const sha = process.env.GITHUB_SHA;
  const pr = mergedReleasePr(repo, sha);
  const headSha = pr?.head.sha;
  if (pr) ensurePrHead(pr);
  const releaseTree = tree(sha);
  const prHeadTree = headSha ? tree(headSha) : null;
  const decision = decideGate({
    releaseTree,
    pr,
    prHeadTree,
    evidence: headSha ? readEvidence(repo, headSha) : { checkRuns: [], statuses: [], owner: '' },
  });
  console.log(`${decision.passed ? '통과 확인' : 'CI 재실행'}: ${decision.reason}`);
  const prebuilt = releaseTree && releaseTree === prHeadTree ? readPrebuilt(repo, headSha) : null;
  console.log(prebuilt ? `미리 만든 설치본 사용: 실행 ${prebuilt}` : '설치본을 새로 빌드');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `passed=${decision.passed}\nprebuilt=${prebuilt ?? ''}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
