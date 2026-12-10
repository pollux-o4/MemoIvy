// 시간 예산: 명령이 2분을 넘으면 경고하고 5분을 넘으면 딸린 프로세스까지 끝내고 실패한다(종료 코드 124, timeout(1)과 같음).
// 사용: node scripts/time-budget.mjs <명령> [인자...]
// 한도는 TEST_WARN_SECONDS·TEST_TIMEOUT_SECONDS로 바꿀 수 있다.
import { spawn } from 'node:child_process';

const seconds = (name, fallback) => {
  const value = Number(process.env[name] ?? fallback);
  if (!(value > 0)) throw new Error(`${name}은 0보다 큰 초여야 한다: ${process.env[name]}`);
  return value;
};
const WARN = seconds('TEST_WARN_SECONDS', 120);
const TIMEOUT = seconds('TEST_TIMEOUT_SECONDS', 300);
const TIMEOUT_CODE = 124;
/** 끝내라는 신호를 무시하면 이만큼 뒤에 강제로 끝낸다(ms). */
const KILL_GRACE = 5_000;
const windows = process.platform === 'win32';

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('실행할 명령이 없다');
// POSIX에서는 프로세스 그룹을 만들어 Xvfb·Electron·브라우저까지 한 번에 끝낸다. Windows의 npm은 셸로만 실행된다.
const child = spawn(command, args, { stdio: 'inherit', detached: !windows, shell: windows });

const signalTree = (signal) => {
  if (windows) { spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']); return; }
  try { process.kill(-child.pid, signal); } catch { /* 이미 끝났다 */ }
};
const report = (level, message) => console.error(process.env.GITHUB_ACTIONS ? `::${level}::${message}` : `[시간 예산] ${message}`);

let timedOut = false;
let forced;
const warning = setTimeout(() => report('warning', `테스트가 ${WARN}초를 넘었다. ${TIMEOUT}초가 되면 중단한다.`), WARN * 1000);
const deadline = setTimeout(() => {
  timedOut = true;
  report('error', `테스트가 ${TIMEOUT}초를 넘어 중단한다.`);
  signalTree('SIGTERM');
  forced = setTimeout(() => signalTree('SIGKILL'), KILL_GRACE);
}, TIMEOUT * 1000);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => signalTree(signal));

const finish = (code) => {
  clearTimeout(warning); clearTimeout(deadline); clearTimeout(forced);
  // 부모만 먼저 끝나고 남은 자식이 있으면 함께 정리한다.
  if (timedOut) signalTree('SIGKILL');
  process.exitCode = timedOut ? TIMEOUT_CODE : code;
};
child.on('error', (error) => { console.error(error.message); finish(127); });
child.on('exit', (code) => finish(code ?? 1));
