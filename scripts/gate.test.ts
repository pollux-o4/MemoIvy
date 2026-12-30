import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const gate = path.resolve('scripts/gate.mjs');
let base = '';
let repo = '';
const calls = () => (existsSync(path.join(base, 'calls')) ? readFileSync(path.join(base, 'calls'), 'utf8').trim().split('\n') : []);
/** 가짜 mise·gh: 부른 인자를 적고 정한 코드로 끝난다. 실제 검사는 돌리지 않는다. */
const fake = (name: string, body = 'exit 0') => {
  const file = path.join(base, 'bin', name);
  writeFileSync(file, `#!/bin/sh\necho "${name} $*" >> "${base}/calls"\n${body}\n`);
  chmodSync(file, 0o755);
};
const env = () => {
  // pre-push 훅 안에서 돌면 GIT_DIR 등이 실제 저장소를 가리킨다.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  return { ...clean, PATH: `${path.join(base, 'bin')}:${process.env.PATH}` };
};
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, env: env(), stdio: 'pipe' });
const run = (...args: string[]) => spawnSync(process.execPath, [gate, ...args], { cwd: repo, env: env(), encoding: 'utf8' }).status;
const edit = (text: string) => writeFileSync(path.join(repo, 'file'), text);

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'memoivy-gate-'));
  repo = path.join(base, 'repo');
  for (const dir of ['bin', 'repo']) mkdirSync(path.join(base, dir));
  fake('mise'); fake('gh');
  git('init', '-q'); edit('1'); git('add', '.'); git('commit', '-qm', '1');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe.skipIf(process.platform === 'win32')('OPS-003 · 로컬 관문', () => {
  it('Given 전체 관문을 통과한 코드 / When 같은 코드를 푸시 / Then 다시 검사하지 않는다', () => {
    expect(run('full')).toBe(0);
    expect(run('push')).toBe(0);
    expect(calls()).toEqual(['mise run --jobs 16 gate:full']);
  });

  it('Given 푸시 관문만 통과한 코드 / When 전체 관문 실행 / Then 전체를 검사한다', () => {
    run('push');
    run('full');
    expect(calls()).toEqual(['mise run --jobs 16 gate:push', 'mise run --jobs 16 gate:full']);
  });

  it('Given 실패한 검사 / When 다시 실행 / Then 통과로 치지 않고 다시 검사한다', () => {
    fake('mise', 'exit 3');
    expect(run('full', '--publish')).toBe(3);
    expect(run('full')).toBe(3);
    expect(calls()).toEqual(['mise run --jobs 16 gate:full', 'mise run --jobs 16 gate:full']);
  });

  it('Given 커밋하지 않은 변경 / When 통과 / Then 기록하지 않고, 결과를 남기려 하면 검사 전에 거절한다', () => {
    edit('2');
    expect(run('full')).toBe(0);
    expect(run('full')).toBe(0);
    expect(run('full', '--publish')).toBe(1);
    expect(calls()).toEqual(['mise run --jobs 16 gate:full', 'mise run --jobs 16 gate:full']);
  });

  it('Given 검사 도중 바뀐 코드 / When 통과 / Then 검사하지 않은 코드의 결과를 남기지 않는다', () => {
    fake('mise', 'echo 3 > file');
    expect(run('full', '--publish')).toBe(1);
    expect(calls()).toEqual(['mise run --jobs 16 gate:full']);
  });

  it('Given GitHub에 남기지 못한 통과 / When 다시 실행 / Then 검사 없이 남기기만 다시 한다', () => {
    fake('gh', 'exit 1');
    expect(run('full', '--publish')).toBe(1);
    fake('gh');
    expect(run('full', '--publish')).toBe(0);
    expect(calls().map((call) => call.split(' ')[0])).toEqual(['mise', 'gh', 'gh']);
  });

  it('Given 통과한 커밋 / When 결과 남기기 / Then 그 커밋에 상태를 남긴다', () => {
    expect(run('full', '--publish')).toBe(0);
    const head = git('rev-parse', 'HEAD').toString().trim();
    expect(calls().at(-1)).toContain(`statuses/${head} -f state=success -f context=로컬 전체 검사`);
  });
});
