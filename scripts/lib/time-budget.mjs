// 검사 실행 시간 예산(SSoT): 경고 시점과 강제 종료 시점. 넘기면 멈춤·대기 누락·느려짐으로 보고 원인을 고친다.
import { spawn } from 'node:child_process';

export const WARN_MS = 2 * 60_000;
export const LIMIT_MS = 5 * 60_000;

/**
 * 명령을 예산 안에서 실행한다. WARN_MS에 경고를 남기고 LIMIT_MS에 프로세스 묶음 전체를 끝낸다.
 * 반환값은 종료 코드(시간 초과는 124, timeout(1)과 같은 관례).
 */
export function runWithBudget(command, args, { label = command, warnMs = WARN_MS, limitMs = LIMIT_MS, cwd, env = process.env } = {}) {
  return new Promise((done) => {
    const started = Date.now();
    // 자식이 띄운 브라우저·서버까지 함께 끝내려고 새 프로세스 묶음으로 띄운다.
    const child = spawn(command, args, { cwd, env, stdio: 'inherit', detached: process.platform !== 'win32' });
    const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
    const warn = setTimeout(() => console.warn(`\n⚠ ${label}: ${warnMs / 1000}초를 넘겼습니다(제한 ${limitMs / 1000}초). 느려진 원인을 확인하세요.`), warnMs);
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      console.error(`\n✖ ${label}: ${limitMs / 1000}초 제한을 넘겨 중단합니다.`);
      try { process.platform === 'win32' ? child.kill() : process.kill(-child.pid, 'SIGKILL'); } catch { /* 이미 끝남 */ }
    }, limitMs);
    child.on('exit', (code, signal) => {
      clearTimeout(warn); clearTimeout(limit);
      console.log(`${label}: ${seconds()}초`);
      done(timedOut ? 124 : code ?? (signal ? 1 : 0));
    });
  });
}
