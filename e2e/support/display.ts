import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { Readable } from 'node:stream';

/**
 * 테스트 파일마다 가상 X 화면을 따로 띄운다. 한 화면을 나눠 쓰면 다른 앱 창이 마우스·포커스를 가로채 동시 실행이 흔들린다.
 * 번호는 Xvfb가 빈 것을 골라 알려 준다(-displayfd). Linux에서만 쓴다.
 */
export async function privateDisplay(): Promise<{ display: string; close: () => void }> {
  const server = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'inherit', 'pipe'] });
  const number = once(server.stdio[3] as Readable, 'data').then(([data]) => String(data).trim());
  const failed = once(server, 'exit').then(([code]) => { throw new Error(`Xvfb가 화면을 열기 전에 끝났다(${code})`); });
  return { display: `:${await Promise.race([number, failed])}`, close: () => { failed.catch(() => undefined); server.kill(); } };
}
