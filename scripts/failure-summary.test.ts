import { expect, test } from 'vitest';
import { failureSummary, reproduceCommand } from './lib/failure-summary.mjs';

const contracts = new Map([['SAVE-001', 'docs/specs/SAVE-001--x.md']]);
const failure = { file: 'e2e/a.e2e.ts', title: 'SAVE-001 · 저장(한 번)', message: 'expected 2 to be 3\nstack', line: 7 };

test('names the contract, the place and the command that reproduces it', () => {
  const text = failureSummary([failure], { contracts, attempt: 1 });
  expect(text).toContain('| [SAVE-001](docs/specs/SAVE-001--x.md) | 저장(한 번) | [e2e/a.e2e.ts:7](e2e/a.e2e.ts) | expected 2 to be 3 |');
  expect(text).toContain('mise run test:e2e -- e2e/a.e2e.ts -t "SAVE-001 · 저장\\(한 번\\)"');
  expect(text).not.toContain('번째 실행');
});

test('keeps a test without a contract', () => {
  expect(failureSummary([{ ...failure, title: '이름' }], { contracts, attempt: 1 })).toContain('| - | 이름 |');
});

test('reports a rerun that hid an earlier failure', () => {
  expect(failureSummary([], { contracts, attempt: 2 })).toContain('재실행으로 가려졌다');
  expect(failureSummary([], { contracts, attempt: 1 })).toBe('');
});

test('escapes the name because vitest reads it as a pattern', () => {
  expect(reproduceCommand({ file: 'f', title: 'a+b' })).toBe('mise run test:e2e -- f -t "a\\+b"');
});
