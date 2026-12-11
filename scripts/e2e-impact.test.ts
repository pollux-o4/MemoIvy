import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { impactOf, planRun, referencedSuites } from './lib/e2e-impact.mjs';

describe('e2e impact', () => {
  it.each([
    ['docs only', ['docs/operations/x.md', 'README.md'], 'none', []],
    ['tests and stories', ['frontend/features/canvas/a.test.ts', 'frontend/shared/b.stories.tsx'], 'none', []],
    ['one feature', ['frontend/features/canvas/Canvas.tsx', 'docs/a.md'], 'some', ['e2e/canvas_camera.e2e.ts', 'e2e/canvas_cards.e2e.ts']],
    ['an e2e suite itself', ['e2e/editing.e2e.ts'], 'some', ['e2e/editing.e2e.ts']],
    ['a deleted e2e suite', ['e2e/gone.e2e.ts'], 'all', []],
    ['shared code', ['frontend/features/canvas/Canvas.tsx', 'frontend/shared/Icon.tsx'], 'all', []],
    ['engine', ['engine/src/main.rs'], 'all', []],
    ['e2e support', ['e2e/support/app.ts'], 'all', []],
    ['the impact rules', ['scripts/lib/e2e-impact.mjs'], 'all', []],
    ['the CI workflow', ['.github/workflows/ci.yml'], 'all', []],
    ['an unknown file', ['new-area/file.x'], 'all', []],
    ['nothing', [], 'none', []],
  ])('%s', (_, files, scope, suites) => {
    expect(impactOf(files)).toMatchObject({ scope, suites });
  });

  it('only names suites that exist', () => {
    expect([...referencedSuites()].filter((file) => !existsSync(file))).toEqual([]);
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
