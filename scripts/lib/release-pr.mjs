// 출시 커밋(main squash)과 그 병합 PR을 다룬다. 출시 관문과 이슈 해소가 같은 규칙을 쓴다(OPS-005).
import { execFileSync } from 'node:child_process';

export function gh(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

export function mergedReleasePr(repo, sha) {
  return gh(`repos/${repo}/commits/${sha}/pulls`).find((p) => p.merged_at && p.base.ref === 'main');
}

export function hasCommit(rev) {
  try {
    git(['cat-file', '-e', `${rev}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

// 병합 시 PR 브랜치가 자동 삭제되면 체크아웃에 그 커밋이 없다. PR 참조는 GitHub이 계속 보관한다.
export function ensurePrHead(pr) {
  if (!hasCommit(pr.head.sha)) execFileSync('git', ['fetch', '--no-tags', 'origin', `refs/pull/${pr.number}/head`], { stdio: 'inherit' });
}

// squash 출시는 dev 커밋을 main 조상으로 만들지 않아 PR 커밋 목록(main..dev)에 이전 출시분이 계속 쌓인다.
// 그래서 이번 출시분은 이전 출시 PR 머리에서 이번 출시 PR 머리까지로 정한다. 이전 출시 PR이 없으면 병합 직전 main을 기준으로 한다.
export function previousReleaseBase(repo, releaseSha) {
  const parent = git(['rev-parse', `${releaseSha}^1`]).trim();
  const previous = mergedReleasePr(repo, parent);
  if (!previous) return parent;
  ensurePrHead(previous);
  return previous.head.sha;
}

export function commitMessages(base, head, cwd) {
  return git(['log', '-z', '--format=%B', `${base}..${head}`], cwd)
    .split('\0')
    .map((m) => m.trim())
    .filter(Boolean);
}
