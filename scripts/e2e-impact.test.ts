import { describe, expect, it } from 'vitest';
import { cloudJobs, impactOf, needsCloudLinux, planRun, referencedAreas, suitesIn } from './lib/e2e-impact.mjs';

const suites = ['e2e/canvas_a.e2e.ts', 'e2e/canvas_b.e2e.ts', 'e2e/editing_a.e2e.ts'];

describe('e2e impact', () => {
  it.each([
    ['docs only', ['docs/operations/x.md', 'README.md'], 'none', []],
    ['tests and stories', ['frontend/features/canvas/a.test.ts', 'frontend/shared/b.stories.tsx'], 'none', []],
    ['one feature', ['frontend/features/canvas/Canvas.tsx', 'docs/a.md'], 'some', ['e2e/canvas_a.e2e.ts', 'e2e/canvas_b.e2e.ts']],
    ['an e2e suite itself', ['e2e/editing_a.e2e.ts'], 'some', ['e2e/editing_a.e2e.ts']],
    ['a deleted e2e suite', ['e2e/gone.e2e.ts'], 'all', []],
    ['shared code', ['frontend/features/canvas/Canvas.tsx', 'frontend/shared/Icon.tsx'], 'all', []],
    ['engine', ['engine/src/main.rs'], 'all', []],
    ['e2e support', ['e2e/support/app.ts'], 'all', []],
    ['the impact rules', ['scripts/lib/e2e-impact.mjs'], 'all', []],
    ['the cloud e2e installer', ['scripts/install-e2e.mjs'], 'all', []],
    ['the CI workflow', ['.github/workflows/ci.yml'], 'all', []],
    ['an unknown file', ['new-area/file.x'], 'all', []],
    ['nothing', [], 'none', []],
  ])('%s', (_, files, scope, selected) => {
    expect(impactOf(files, suites)).toMatchObject({ scope, suites: selected });
  });

  it('only names areas that have suites', () => {
    expect([...referencedAreas()].filter((area) => suitesIn(area).length === 0)).toEqual([]);
  });
});

describe('CI run plan', () => {
  const docsPush = { event: 'push', ref: 'refs/heads/dev', releasePending: false, files: ['docs/a.md'] };
  it.each([
    ['a dev push follows its changes', docsPush, 'none'],
    ['a pull request follows its changes', { ...docsPush, event: 'pull_request', ref: 'refs/pull/1/merge' }, 'none'],
    ['a pending release checks everything', { ...docsPush, releasePending: true }, 'all'],
    ['an unknown base checks everything', { ...docsPush, files: null }, 'all'],
    ['a main push checks everything', { ...docsPush, ref: 'refs/heads/main' }, 'all'],
    ['a manual run checks everything', { ...docsPush, event: 'workflow_dispatch' }, 'all'],
  ])('%s', (_, run, scope) => {
    expect(planRun(run).scope).toBe(scope);
  });
});

describe('OPS-003 · 클라우드 e2e 작업 나누기', () => {
  const all = { scope: 'all', suites: [], reason: '', linux: true } as const;
  const on = (os: string, jobs: ReturnType<typeof cloudJobs>) => jobs.filter((job) => job.os.startsWith(os)).map((job) => job.suites);

  it('Given 전체 검사 / Then 두 운영체제 모두 모든 파일을 한 번씩 맡고 Windows는 파일마다 작업을 나눈다', () => {
    const jobs = cloudJobs(all, suites);
    expect(on('windows', jobs)).toEqual(suites);
    expect(on('ubuntu', jobs).flatMap((files) => files.split(' ')).sort()).toEqual(suites);
  });
  it('Given 로컬 관문이 Linux를 맡은 일부 검사 / Then 영향받는 파일의 Windows 작업만 만든다', () => {
    expect(cloudJobs({ ...all, scope: 'some', suites: [suites[0]], linux: false }, suites).map((job) => job.suites)).toEqual([suites[0]]);
  });
  it('Given 영향 없는 변경 / Then 작업을 만들지 않는다', () => {
    expect(cloudJobs({ ...all, scope: 'none' }, suites)).toEqual([]);
  });
});

describe('OPS-003 · 클라우드 Linux 검사', () => {
  const owner = 'owner';
  it.each([
    ['소유자의 dev 푸시', { event: 'push', ref: 'refs/heads/dev' }, false],
    ['소유자의 PR', { event: 'pull_request', ref: 'refs/pull/1/merge', author: owner }, false],
    ['로컬 결과를 쓰는 수동 실행', { event: 'workflow_dispatch', ref: 'refs/heads/dev', localLinux: true }, false],
    ['봇 PR', { event: 'pull_request', ref: 'refs/pull/1/merge', author: 'dependabot[bot]' }, true],
    ['수동 실행', { event: 'workflow_dispatch', ref: 'refs/heads/dev' }, true],
    ['출시 재검사', { event: 'push', ref: 'refs/heads/main' }, true],
    ['모르는 실행', { event: 'other', ref: '' }, true],
  ])('Given %s / Then 클라우드 Linux 검사 = %s', (_, run, expected) => {
    expect(needsCloudLinux({ ...run, owner })).toBe(expected);
  });
});
