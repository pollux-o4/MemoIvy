import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import { runWithBudget } from './lib/time-budget.mjs';

test('제한 안에 끝나면 명령의 종료 코드를 그대로 돌려준다', async () => {
  await expect(runWithBudget(process.execPath, ['-e', 'process.exit(3)'], { label: 'ok' })).resolves.toBe(3);
});

test('경고 시점에 경고를 남기고 제한을 넘기면 묶음째 끝내고 124를 돌려준다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const started = Date.now();
  await expect(runWithBudget(process.execPath, ['-e', 'setTimeout(() => {}, 10_000)'], { label: 'slow', warnMs: 50, limitMs: 400 })).resolves.toBe(124);
  expect(Date.now() - started).toBeLessThan(3_000);
  expect(warn).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

test.skipIf(process.platform === 'win32')('실패로 끝나도 검사가 만든 임시 파일을 지운다', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-budget-'));
  const report = path.join(dir, 'made');
  const script = `const fs = require('node:fs'); const made = fs.mkdtempSync(require('node:os').tmpdir() + '/x-'); fs.writeFileSync(${JSON.stringify(report)}, made); process.exit(1);`;
  await expect(runWithBudget(process.execPath, ['-e', script], { label: 'temp' })).resolves.toBe(1);
  expect(existsSync(readFileSync(report, 'utf8'))).toBe(false);
  rmSync(dir, { recursive: true, force: true });
});
