// 출시 커밋(main squash)에 연결된 병합 PR을 찾는다. 출시 관문과 이슈 해소가 같은 규칙을 쓴다(OPS-005).
import { execFileSync } from 'node:child_process';

export function gh(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));
}

export function mergedReleasePr(repo, sha) {
  return gh(`repos/${repo}/commits/${sha}/pulls`).find((p) => p.merged_at && p.base.ref === 'main');
}
