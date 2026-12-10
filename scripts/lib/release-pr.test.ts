import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { commitMessages } from './release-pr.mjs';

// Git 훅(pre-push 등) 안에서 돌면 GIT_DIR 같은 변수가 물려 와 임시 저장소 대신 작업 저장소에 커밋·설정을 쓴다.
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

// dev 작은 커밋 → main squash 출시 → main을 dev에 병합하는 출시 흐름(ADR-0014)을 임시 저장소로 재현한다.
const dir = mkdtempSync(join(tmpdir(), 'release-pr-'));
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
const commit = (msg: string) => git('commit', '-q', '--allow-empty', '-m', msg);
/** 출시하고 그 PR 머리를 돌려준다. */
const release = (title: string) => {
  const head = git('rev-parse', 'dev');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--squash', 'dev');
  commit(title);
  git('checkout', '-q', 'dev');
  git('merge', '-q', '--no-edit', 'main');
  return head;
};

git('init', '-q', '-b', 'main');
git('config', 'user.email', 't@t');
git('config', 'user.name', 't');
commit('init');
git('checkout', '-q', '-b', 'dev');
commit('fix: old\n\nCloses: #1');
const previousHead = release('release: 1');
for (let i = 0; i < 300; i += 1) commit(`chore: c${i}`);
commit('fix: new\n\nCloses: #2');
const head = release('release: 2');
const messages = commitMessages(previousHead, head, dir);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('released commit range', () => {
  it('reads every commit of the release without a count limit', () => {
    expect(messages.filter((m) => m.startsWith('chore:'))).toHaveLength(300);
  });

  it('excludes commits shipped in the previous release, which the PR commit list (main..dev) keeps', () => {
    expect(git('log', '--format=%s', `main~1..${head}`)).toContain('fix: old');
    expect(messages.some((m) => m.includes('Closes: #1'))).toBe(false);
  });

  it('keeps multi-line messages whole', () => {
    expect(messages).toContain('fix: new\n\nCloses: #2');
  });
});
