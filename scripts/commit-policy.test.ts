import { describe, expect, it } from 'vitest';
import { issueLinks, issuesToClose, messageErrors } from './commit-policy.mjs';

const co = 'Co-Authored-By: Claude <noreply@anthropic.com>';

describe('commit policy', () => {
  it.each([
    ['closes', `feat(editor): 메모 고정\n\nCloses: #18\n${co}`],
    ['refs', 'fix(desktop): 창 복원\n\nRefs: #17'],
    ['explicit none', 'perf(canvas): 휠 확대 합치기\n\nIssue: none'],
    ['exempt type without trailer', 'docs(architecture): C4 축소'],
    ['release commit', 'release: MemoIvy 0.1.9'],
    ['merge commit', "Merge branch 'main' into dev"],
    ['dependabot commit (squash title is rewritten on merge)', 'build(deps): bump sha2 in /engine in the minor-and-patch group\n\nSigned-off-by: dependabot[bot] <support@github.com>'],
    ['dependabot dev dependency commit', 'build(deps-dev): bump vitest from 3.0.0 to 3.1.0'],
  ])('accepts %s', (_, message) => {
    expect(messageErrors(message)).toEqual([]);
  });

  it('requires an issue decision on user-facing changes', () => {
    expect(messageErrors(`feat(editor): 메모 고정\n\n${co}`)).toHaveLength(1);
  });

  it('rejects a bad subject', () => {
    expect(messageErrors('feat: add pin\n\nIssue: none')).toHaveLength(1);
    expect(messageErrors('fix(editor): 고정을 고쳤습니다\n\nIssue: none')).toHaveLength(1);
    expect(messageErrors('build(desktop): add flag')).toHaveLength(1); // 봇 접두어(deps)가 아닌 build는 예외가 아니다
  });

  it('reads only trailer lines, not prose mentions', () => {
    expect(issueLinks('fix(x): 설명\n\n본문에서 Closes: #3 언급\nRefs: #4\nCloses: #5')).toEqual({ closes: [5], refs: [4], none: false });
  });

  it('collects unique issues to close across commits', () => {
    expect(issuesToClose(['a\n\nCloses: #18', 'b\n\nCloses: #3\nRefs: #9', 'c\n\nCloses: #18'])).toEqual([3, 18]);
  });
});
