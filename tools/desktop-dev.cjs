const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { displayServer } = require('../desktop/display_server.cjs');
const { toArgs } = require('../desktop/chromium_switches.cjs');
const { DEFAULT_DEV_PORT } = require('../desktop/app_context.cjs');
const { claimDevSession, sessionAddress } = require('./dev_session.cjs');
const { restartOnChange } = require('./restart_on_change.cjs');
const children = new Set();
let stopping = false;
let desktop;
function parsePort(argv, env) {
  let raw;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') raw = argv[i + 1];
    else if (arg.startsWith('--port=')) raw = arg.slice('--port='.length);
    else if (!arg.startsWith('-') && raw === undefined) raw = arg;
  }
  raw ??= env.MEMOIVY_DEV_PORT || env.PORT;
  const port = raw === undefined ? DEFAULT_DEV_PORT : Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`유효하지 않은 포트 번호입니다: ${raw}`);
  }
  return port;
}
function start(command, args, env = {}) {
  const child = spawn(command, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
  children.add(child);
  child.on('exit', () => children.delete(child));
  child.on('error', error => { console.error(error.message); stop(1); });
  return child;
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  desktop?.close();
  for (const child of children) child.kill('SIGTERM');
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
function ready(url, timeout = 30000) {
  const end = Date.now() + timeout;
  return new Promise((resolve, reject) => {
    function poll() {
      const request = http.get(url, response => { response.resume(); resolve(); });
      request.on('error', () => Date.now() > end ? reject(new Error('화면 서버 시작 시간 초과')) : setTimeout(poll, 150));
      request.setTimeout(1000, () => request.destroy());
    }
    poll();
  });
}
(async () => {
  const port = parsePort(process.argv.slice(2), process.env);
  const devUrl = `http://127.0.0.1:${port}`;
  const build = start('cargo', ['build', '--manifest-path', 'engine/Cargo.toml', '--locked']);
  const code = await new Promise(resolve => build.on('exit', resolve));
  if (code !== 0 || stopping) return stop(1);
  // 빌드가 된 뒤에 넘겨받아, 빌드에 실패하면 쓰던 앱이 그대로 남는다.
  const { replaced } = await claimDevSession({ address: sessionAddress(port), onReplaced: () => { console.log('새 개발 실행이 시작되어 이 앱을 저장 후 종료합니다.'); stop(); } });
  if (replaced) console.log('켜져 있던 개발 앱을 종료하고 새로 시작합니다.');
  if (stopping) return;
  const vite = start(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js')], { MEMOIVY_DEV_PORT: String(port) });
  vite.on('exit', code => stop(code || 0));
  await ready(devUrl);
  if (stopping) return;
  // 시작 스위치를 미리 붙여 main의 재실행(부모 추적이 끊김)을 피한다.
  const launch = () => start(require('electron'), [...toArgs(displayServer(process.platform, process.env).launchSwitches), '.'], { MEMOIVY_RENDERER_URL: devUrl });
  desktop = restartOnChange({ dir: path.join(root, 'desktop'), launch, onExit: code => stop(code || 0) });
})().catch(error => { console.error(error.message); stop(1); });
