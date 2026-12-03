#!/usr/bin/env node
// 출시 공개 뒤 이슈 해소(OPS-005): 이번 출시분 커밋(이전 출시 PR 머리..이번 출시 PR 머리)에서 `Closes: #N`을 모아 해당 이슈를 출시 버전과 함께 닫는다.
// squash 병합은 dev 커밋 메시지를 main에 남기지 않으므로 dev git 이력을 근거로 쓴다.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { issuesToClose } from './commit-policy.mjs';
import { commitMessages, ensurePrHead, mergedReleasePr, previousReleaseBase } from './lib/release-pr.mjs';

function main() {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, TAG: tag } = process.env;
  const pr = mergedReleasePr(repo, sha);
  if (!pr) return console.log('병합 PR이 없어 해소할 이슈를 찾지 않는다');
  ensurePrHead(pr);
  const issues = issuesToClose(commitMessages(previousReleaseBase(repo, sha), pr.head.sha));
  for (const issue of issues) {
    const state = JSON.parse(execFileSync('gh', ['issue', 'view', String(issue), '--repo', repo, '--json', 'state'], { encoding: 'utf8' })).state;
    if (state !== 'OPEN') continue;
    execFileSync('gh', ['issue', 'close', String(issue), '--repo', repo, '--reason', 'completed', '--comment', `MemoIvy ${tag}에서 해소했습니다.`], { stdio: 'inherit' });
  }
  console.log(`해소 대상: ${issues.length ? issues.map((n) => `#${n}`).join(', ') : '없음'}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
