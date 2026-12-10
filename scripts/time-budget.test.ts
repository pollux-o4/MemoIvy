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
