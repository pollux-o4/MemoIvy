// 검사 실행 시간 예산(SSoT): 경고 시점과 강제 종료 시점. 넘기면 멈춤·대기 누락·느려짐으로 보고 원인을 고친다.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const WARN_MS = 2 * 60_000;
export const LIMIT_MS = 5 * 60_000;
const windows = process.platform === 'win32';
/** 중단된 앱이 끝나며 폴더를 되살리는지 지켜볼 횟수와 간격. */
const SWEEPS = 4;
const SWEEP_MS = 200;

/** 자식이 띄운 브라우저·서버까지 함께 신호를 보낸다. */
function signalTree(child, signal) {
  if (windows) { spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']); return; }
  try { process.kill(-child.pid, signal); } catch { /* 이미 끝남 */ }
}

/** 실행 폴더를 지운다. 중단된 실행은 끝나는 중인 앱이 폴더를 다시 만들 수 있어 잠시 지켜본다. 못 지워도 검사 결과는 바꾸지 않는다. */
async function removeTemp(temp, aborted) {
  try {
    for (let left = aborted ? SWEEPS : 1; left > 0; left--) {
      if (existsSync(temp)) rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      if (left > 1) await sleep(SWEEP_MS);
    }
  } catch (error) { console.warn(`임시 폴더를 지우지 못했습니다: ${error.message}`); }
}

/**
 * 명령을 예산 안에서 실행한다. WARN_MS에 경고를 남기고 LIMIT_MS에 프로세스 묶음 전체를 끝낸다.
 * 임시 파일은 실행 전용 폴더에 모아 실패·중단으로 끝나도 함께 지운다(Windows는 TMPDIR을 쓰지 않아 그대로 둔다).
 * 반환값은 종료 코드(시간 초과는 124, timeout(1)과 같은 관례).
 */
export function runWithBudget(command, args, { label = command, warnMs = WARN_MS, limitMs = LIMIT_MS, cwd, env = process.env } = {}) {
  return new Promise((done) => {
    const started = Date.now();
    const temp = windows ? undefined : mkdtempSync(path.join(tmpdir(), 'memoivy-run-'));
    // POSIX는 묶음째 끝내려고 새 프로세스 묶음으로 띄운다. Windows의 npm은 셸로만 실행된다.
    const child = spawn(command, args, { cwd, env: temp ? { ...env, TMPDIR: temp } : env, stdio: 'inherit', detached: !windows, shell: windows });
    const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
    const warn = setTimeout(() => console.warn(`\n⚠ ${label}: ${warnMs / 1000}초를 넘겼습니다(제한 ${limitMs / 1000}초). 느려진 원인을 확인하세요.`), warnMs);
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      console.error(`\n✖ ${label}: ${limitMs / 1000}초 제한을 넘겨 중단합니다.`);
      signalTree(child, 'SIGKILL');
    }, limitMs);
    // 묶음이 달라 Ctrl+C가 자식에게 닿지 않으므로 직접 넘긴다.
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const forward = (signal) => signalTree(child, signal);
    for (const signal of signals) process.on(signal, forward);
    const cleanup = () => {
      clearTimeout(warn); clearTimeout(limit);
      for (const signal of signals) process.off(signal, forward);
    };
    child.on('error', async (error) => { cleanup(); if (temp) await removeTemp(temp, false); console.error(error.message); done(127); });
    child.on('exit', async (code, signal) => {
      cleanup();
      console.log(`${label}: ${seconds()}초`);
      if (temp) await removeTemp(temp, code !== 0);
      done(timedOut ? 124 : code ?? (signal ? 1 : 0));
    });
  });
}
