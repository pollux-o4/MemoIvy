import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { expect, test } from 'vitest';

const script = path.join(import.meta.dirname, 'time-budget.mjs');
const run = (code: string, env: Record<string, string> = {}) => spawnSync(process.execPath, [script, process.execPath, '-e', code], {
  encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env },
});
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('제시간에 끝나면 종료 코드를 그대로 넘기고 아무 말도 하지 않는다', () => {
  expect(run('process.exit(3)')).toMatchObject({ status: 3, stderr: '' });
});

test('경고 시간을 넘기면 알리고 계속 돌린다', () => {
  const result = run('setTimeout(() => {}, 400)', { TEST_WARN_SECONDS: '0.1' });
  expect(result.status).toBe(0);
  expect(result.stderr).toContain('0.1초를 넘었다');
});

test.skipIf(process.platform === 'win32')('제한 시간을 넘기면 손자 프로세스까지 끝내고 124로 실패한다', async () => {
  const result = run("const c = require('child_process').spawn('sleep', ['30']); console.log(c.pid); setInterval(() => {}, 1000)", { TEST_TIMEOUT_SECONDS: '0.3' });
  expect(result.status).toBe(124);
  const grandchild = Number(result.stdout.trim());
  expect(grandchild).toBeGreaterThan(0);
  await expect.poll(() => alive(grandchild)).toBe(false);
});
