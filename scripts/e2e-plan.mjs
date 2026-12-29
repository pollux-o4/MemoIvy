#!/usr/bin/env node
// 돌릴 e2e를 정한다(OPS-003).
//   CI: node scripts/e2e-plan.mjs            결과를 GITHUB_OUTPUT(scope·linux·jobs)에 쓴다.
//   로컬: node scripts/e2e-plan.mjs --run     origin/dev 이후 변경(커밋 전 포함)에 맞는 e2e를 돌린다.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { cloudJobs, impactOf, needsCloudLinux, planRun } from './lib/e2e-impact.mjs';
import { gh, hasCommit } from './lib/release-pr.mjs';

const CI_PASSED_RUNS = 30;
const lines = (args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8' }).split('\n').filter(Boolean);
const changedSince = (base) => lines(['diff', '--name-only', '--no-renames', base]);

function isAncestor(sha) {
  return hasCommit(sha) && spawnSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD']).status === 0;
}

/** dev에서 마지막으로 통과한 커밋. 직전 푸시를 기준으로 하면 실패·취소된 실행이 검사하지 못한 변경을 놓친다. */
function lastPassed(repo) {
  const runs = gh(`repos/${repo}/actions/workflows/ci.yml/runs?branch=dev&status=success&per_page=${CI_PASSED_RUNS}`).workflow_runs;
  // dev→main PR 실행은 검사를 건너뛴 채 성공으로 남아 근거가 되지 않는다.
  return runs.find((run) => run.event !== 'pull_request' && isAncestor(run.head_sha))?.head_sha;
}

/** 이벤트별 비교 기준 커밋(Strategy). */
const BASES = {
  push: ({ GITHUB_REPOSITORY }) => lastPassed(GITHUB_REPOSITORY),
  pull_request: ({ BASE_SHA }) => lines(['merge-base', BASE_SHA, 'HEAD'])[0],
};

/** 근거를 얻지 못하면 fallback으로 전체 실행 쪽을 고른다. */
function attempt(read, fallback) {
  try { return read(); } catch (error) { console.error(`근거 확인 실패: ${error.message}`); return fallback; }
}

function ciPlan(env) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_REPOSITORY: repo } = env;
  const releasePending = attempt(() => gh(`repos/${repo}/pulls?state=open&base=main&head=${repo.split('/')[0]}:dev`).length > 0, true);
  const files = attempt(() => { const base = BASES[event]?.(env); return base ? changedSince(base) : null; }, null);
  const linux = needsCloudLinux({ event, ref, author: env.PR_AUTHOR, owner: repo.split('/')[0], localLinux: env.LOCAL_LINUX === 'true' });
  return { ...planRun({ event, ref, releasePending, files }), linux };
}

function localPlan() {
  const [base] = lines(['merge-base', 'origin/dev', 'HEAD']);
  return impactOf([...changedSince(base), ...lines(['ls-files', '--others', '--exclude-standard'])]);
}

const local = process.argv.includes('--run');
const plan = local ? localPlan() : ciPlan(process.env);
if (!local) console.log(`Linux 검사: ${plan.linux ? '클라우드' : '로컬 관문'}`);
console.log(`e2e ${plan.scope}: ${plan.reason}${plan.suites.length ? `\n${plan.suites.join('\n')}` : ''}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scope=${plan.scope}\nlinux=${plan.linux}\njobs=${JSON.stringify(cloudJobs(plan))}\n`);
if (local && plan.scope !== 'none') process.exit(spawnSync('mise', ['run', 'test:e2e', '--', ...plan.suites], { stdio: 'inherit' }).status ?? 1);
