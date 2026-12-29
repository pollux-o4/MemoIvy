import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLOUD_FULL_CHECK, LOCAL_FULL_STATUS, WINDOWS_FULL_CHECK } from './lib/release-evidence.mjs';
import { decideGate } from './release-ci-gate.mjs';

const pr = { number: 10 };
const check = (name: string, over = {}) => ({ name, app: { slug: 'github-actions' }, conclusion: 'success', ...over });
const local = (over = {}) => ({ context: LOCAL_FULL_STATUS, state: 'success', creator: { login: 'owner' }, ...over });
const evidence = (checkRuns: unknown[], statuses: unknown[] = []) => ({ checkRuns, statuses, owner: 'owner' });
const same = { releaseTree: 't', pr, prHeadTree: 't' };
const cloud = evidence([check(CLOUD_FULL_CHECK)]);

describe('OPS-005 · 출시 관문', () => {
  it.each([
    ['클라우드 전체 검사', cloud],
    ['클라우드 Windows와 로컬 Linux', evidence([check(WINDOWS_FULL_CHECK)], [local()])],
  ])('Given 같은 코드의 통과 기록(%s) / When 출시 / Then 다시 검사하지 않는다', (_, passed) => {
    expect(decideGate({ ...same, evidence: passed }).passed).toBe(true);
  });

  it.each([
    ['병합 PR 없음', { ...same, pr: undefined, evidence: cloud }],
    ['다른 코드', { ...same, prHeadTree: 'other', evidence: cloud }],
    ['실패한 검사', { ...same, evidence: evidence([check(CLOUD_FULL_CHECK, { conclusion: 'failure' })]) }],
    ['일부만 돌려 건너뛴 검사', { ...same, evidence: evidence([check(CLOUD_FULL_CHECK, { conclusion: 'skipped' })]) }],
    ['다른 앱이 남긴 검사', { ...same, evidence: evidence([check(CLOUD_FULL_CHECK, { app: { slug: 'other' } })]) }],
    ['Windows만 통과', { ...same, evidence: evidence([check(WINDOWS_FULL_CHECK)]) }],
    ['로컬만 통과', { ...same, evidence: evidence([], [local()]) }],
    ['소유자가 아닌 사람이 남긴 로컬 결과', { ...same, evidence: evidence([check(WINDOWS_FULL_CHECK)], [local({ creator: { login: 'other' } })]) }],
    ['나중에 실패로 바뀐 로컬 결과', { ...same, evidence: evidence([check(WINDOWS_FULL_CHECK)], [local({ state: 'failure' }), local()]) }],
  ])('Given %s / When 출시 / Then 전체를 다시 검사한다', (_, input) => {
    expect(decideGate(input).passed).toBe(false);
  });

  it('CI가 남기는 이름과 같은 이름을 찾는다', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
    for (const name of [CLOUD_FULL_CHECK, WINDOWS_FULL_CHECK]) expect(workflow).toContain(`    name: ${name}\n`);
  });
});
