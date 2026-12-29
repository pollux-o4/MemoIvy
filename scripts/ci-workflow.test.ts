import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');

describe('OPS-003 · 클라우드 e2e 결과 모음', () => {
  const verdict = workflow.match(/- run: (test "\$PLAN".+)/)?.[1] ?? '';
  const passes = (PLAN: string, RUN: string, JOBS: string) => spawnSync('bash', ['-ec', verdict], { env: { PLAN, RUN, JOBS } }).status === 0;
  const some = '[{"os":"windows-2025"}]';

  it.each([
    ['모든 작업 통과', 'success', 'success', some, true],
    ['돌릴 것이 없음', 'success', 'skipped', '[]', true],
    ['작업 실패', 'success', 'failure', some, false],
    ['엔진 준비가 실패해 건너뜀', 'success', 'skipped', some, false],
    ['검사 범위를 정하지 못함', 'failure', 'skipped', '', false],
  ])('Given %s / Then 필수 체크 통과 = %5$s', (_, plan, run, jobs, expected) => {
    expect(passes(plan, run, jobs)).toBe(expected);
  });
});

it('OPS-003 · 엔진 캐시 키는 엔진이 engine 밖에서 읽는 파일을 모두 담는다', () => {
  const key = workflow.match(/key: engine-debug-.*hashFiles\((.+)\)/)?.[1] ?? '';
  const sources = readdirSync('engine/src', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.rs')).map((name) => path.join('engine/src', name));
  const outside = sources.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/include(?:_str|_bytes)?!\(\s*"([^"]+)"/g)].map(([, target]) => path.posix.join(path.posix.dirname(file), target)))
    .filter((file) => !file.startsWith('engine/src/'));
  expect(outside.filter((file) => !key.includes(`'${file}'`))).toEqual([]);
});
