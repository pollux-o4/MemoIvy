#!/usr/bin/env node
// 로컬 관문(OPS-003): 무거운 검사를 로컬에서 동시에 돌리고, 통과한 코드(트리)를 기록해 같은 코드를 다시 검사하지 않는다.
//   node scripts/gate.mjs push              푸시 전: 정적·단위·비밀정보 + 변경에 영향받는 e2e
//   node scripts/gate.mjs full              출시 전: 정적·단위·비밀정보 + e2e·스토리·메모리 전체
//   node scripts/gate.mjs full --publish    통과 결과를 GitHub 커밋 상태로 남긴다(출시 관문의 근거)
// 무엇을 돌리는지는 .mise.toml의 gate:<단계> 의존 목록에만 적는다.
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { hasPassed, LEVELS, recordPass } from './lib/evidence-ledger.mjs';
import { LOCAL_FULL_STATUS } from './lib/release-evidence.mjs';
import { runWithBudget } from './lib/time-budget.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const [level, ...options] = process.argv.slice(2);
const publish = options.includes('--publish');
if (!LEVELS.includes(level) || options.some((option) => option !== '--publish') || (publish && level !== 'full')) {
  console.error('사용법: gate.mjs push | full [--publish]');
  process.exit(2);
}

/** 가벼운 검사가 자리를 차지해 가장 긴 e2e가 늦게 출발하지 않도록 mise 기본 한도(8)를 넘긴다. 무거운 검사의 코어 배분은 lib/worker-budget.mjs가 맡는다. */
const JOBS = '16';

const ledger = path.resolve(git('rev-parse', '--git-common-dir'), 'memoivy-passed-trees');
/** 커밋한 코드와 작업 트리가 같을 때만 트리 해시가 검사한 코드를 가리킨다. */
const committedTree = () => (git('status', '--porcelain') ? null : git('rev-parse', 'HEAD^{tree}'));

const before = committedTree();
if (publish && !before) {
  console.error('커밋하지 않은 변경이 있어 결과를 남길 수 없습니다. 커밋한 뒤 다시 실행하세요.');
  process.exit(1);
}
if (before && hasPassed(ledger, level, before)) console.log(`검사 생략: 이 코드는 이미 ${level} 관문을 통과했습니다.`);
else {
  const code = await runWithBudget('mise', ['run', '--jobs', JOBS, `gate:${level}`], { label: `gate:${level}` });
  if (code) process.exit(code);
  // 검사하는 동안 코드가 바뀌었으면 무엇을 검사했는지 알 수 없어 남기지 않는다.
  if (before && committedTree() === before) recordPass(ledger, level, before);
  else {
    console.log('통과했지만 기록하지 않았습니다: 커밋하지 않은 변경이 있습니다.');
    if (publish) process.exit(1);
  }
}
if (publish) {
  const posted = spawnSync('gh', ['api', '--silent', `repos/{owner}/{repo}/statuses/${git('rev-parse', 'HEAD')}`,
    '-f', 'state=success', '-f', `context=${LOCAL_FULL_STATUS}`, '-f', 'description=정적·단위·Linux e2e·스토리·메모리 통과'], { stdio: 'inherit' });
  if (posted.status !== 0) {
    console.error('검사는 통과했지만 GitHub에 남기지 못했습니다. 커밋을 푸시했는지 확인하고 다시 실행하세요(검사는 다시 돌지 않습니다).');
    process.exit(1);
  }
  console.log(`GitHub에 '${LOCAL_FULL_STATUS}' 통과를 남겼습니다.`);
}
