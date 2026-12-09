import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { unguardedTests } from './e2e-platform-guard.mjs';

test('flags an OS-only command in a test without a platform guard', () => {
  const source = "test('hosts', async () => {\n  spawn('pgrep', ['-f', 'x']);\n});\n";
  expect(unguardedTests(source)).toEqual(['hosts: pgrep는 linux 전용이라 skipIf/runIf로 감싼다']);
});

test('accepts a guarded test and leaves neighbours alone', () => {
  const source = [
    "test.skipIf(process.platform !== 'linux')('hosts', async () => { spawn('pgrep', []); });",
    "test('plain', async () => { spawn('node', []); });",
  ].join('\n');
  expect(unguardedTests(source)).toEqual([]);
});

test('every e2e suite guards its OS-only commands', () => {
  const suites = readdirSync('e2e').filter((file) => file.endsWith('.e2e.ts'));
  expect(suites.flatMap((file) => unguardedTests(readFileSync(`e2e/${file}`, 'utf8')))).toEqual([]);
});
