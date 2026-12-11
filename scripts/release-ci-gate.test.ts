import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decideGate, FULL_CHECK } from './release-ci-gate.mjs';

const pr = { number: 10 };
const fullCheck = { name: FULL_CHECK, app: { slug: 'github-actions' }, conclusion: 'success' };

describe('release CI gate', () => {
  it('passes when the merged PR head has the same tree and a successful full check', () => {
    expect(decideGate({ releaseTree: 't', pr, prHeadTree: 't', checkRuns: [fullCheck] }).passed).toBe(true);
  });

  it.each([
    ['no merged PR', { releaseTree: 't', pr: undefined, prHeadTree: null, checkRuns: [] }],
    ['different code', { releaseTree: 't', pr, prHeadTree: 'other', checkRuns: [fullCheck] }],
    ['failed CI', { releaseTree: 't', pr, prHeadTree: 't', checkRuns: [{ ...fullCheck, conclusion: 'failure' }] }],
    ['a check skipped because only part of the e2e ran', { releaseTree: 't', pr, prHeadTree: 't', checkRuns: [{ ...fullCheck, conclusion: 'skipped' }] }],
    ['a check from another app', { releaseTree: 't', pr, prHeadTree: 't', checkRuns: [{ ...fullCheck, app: { slug: 'other' } }] }],
  ])('falls back to rerunning CI on %s', (_, input) => {
    expect(decideGate(input).passed).toBe(false);
  });

  it('looks for the check name that CI reports', () => {
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toContain(`name: ${FULL_CHECK}\n`);
  });
});
