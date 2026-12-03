// 출시 커밋(main squash)에 연결된 병합 PR을 찾는다. 출시 관문과 이슈 해소가 같은 규칙을 쓴다(OPS-005).
import { execFileSync } from 'node:child_process';

export function gh(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));
}

export function mergedReleasePr(repo, sha) {
  return gh(`repos/${repo}/commits/${sha}/pulls`).find((p) => p.merged_at && p.base.ref === 'main');
}

// GitHub는 PR 커밋 목록을 최대 250개까지만 준다. 넘으면 이슈 연결을 빠뜨리지 않게 실패한다.
const PR_COMMIT_LIMIT = 250;

export function prCommitMessages(repo, pr) {
  if (pr.commits > PR_COMMIT_LIMIT) throw new Error(`PR #${pr.number} 커밋 ${pr.commits}개가 API 한도 ${PR_COMMIT_LIMIT}개를 넘는다`);
  const out = execFileSync('gh', ['api', '--paginate', '--jq', '.[].commit.message | @json', `repos/${repo}/pulls/${pr.number}/commits?per_page=100`], { encoding: 'utf8' });
  return out.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}
