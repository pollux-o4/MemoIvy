import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { currentContracts } from './lib/contracts.mjs';
import { unlinkedTests } from './e2e-contract-ids.mjs';

const known = new Set(['SAVE-001']);

test('accepts titles that start with a known contract', () => {
  const source = "test('SAVE-001 · a', () => {});\ntest.each(['x'])('SAVE-001 · %s', () => {});\ntest.skipIf(process.platform !== 'linux')('SAVE-001 · b', () => {});\n";
  expect(unlinkedTests(source, known)).toEqual([]);
});

test('reports missing and unknown contracts', () => {
  const source = "test('plain', () => {});\ntest.skipIf(process.platform !== 'linux')('SAVE-999 · gone', () => {});\n";
  expect(unlinkedTests(source, known)).toEqual(['plain: 제목을 명세 ID로 시작한다(예: SAVE-001 · …)', 'SAVE-999 · gone: SAVE-999 명세가 없다']);
});

test('every e2e test names a current contract', () => {
  const suites = readdirSync('e2e').filter((file) => file.endsWith('.e2e.ts'));
  expect(suites.flatMap((file) => unlinkedTests(readFileSync(`e2e/${file}`, 'utf8'), currentContracts()))).toEqual([]);
});
