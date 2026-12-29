'use strict';
// 같은 포트의 개발 실행은 하나만 둔다. 새로 실행하면 이전 실행이 스스로 정리(초안 저장·자식 종료)하고 끝난 뒤 자리를 넘겨받는다.
// PID 파일 대신 로컬 소켓을 쓴다. 프로세스가 끝나면 OS가 연결을 끊어 주므로 종료 시점이 정확하고 엉뚱한 프로세스를 끄지 않는다.

const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const EXIT_TIMEOUT_MS = 15_000;

function sessionAddress(port, { platform = process.platform, env = process.env } = {}) {
  const name = `memoivy-dev-${port}`;
  return platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(env.XDG_RUNTIME_DIR || os.tmpdir(), `${name}.sock`);
}

/** 이전 실행에 종료를 요청하고 프로세스가 끝날 때까지 기다린다. 이전 실행이 없으면 false다. */
function replacePrevious(address, timeoutMs) {
  return new Promise((resolve, reject) => {
    let connected = false;
    const socket = net.connect(address, () => { connected = true; });
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('이전 개발 앱이 제때 끝나지 않았습니다. 앱을 직접 닫고 다시 실행해 주세요.')); }, timeoutMs);
    socket.on('error', (error) => { if (!connected && !['ENOENT', 'ECONNREFUSED'].includes(error.code)) { clearTimeout(timer); reject(error); } });
    socket.on('close', () => { clearTimeout(timer); resolve(connected); });
    socket.resume();
  });
}

/** @param onReplaced () => void  새 실행이 자리를 요구할 때. 정리한 뒤 프로세스를 끝내야 한다. */
async function claimDevSession({ address, onReplaced, timeoutMs = EXIT_TIMEOUT_MS }) {
  const replaced = await replacePrevious(address, timeoutMs);
  if (process.platform !== 'win32') fs.rmSync(address, { force: true }); // 비정상 종료가 남긴 소켓 파일
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.unref(); // 연결은 프로세스가 끝날 때 끊겨 종료 완료를 알린다
    onReplaced();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(address, resolve); });
  server.unref();
  return { replaced };
}

module.exports = { claimDevSession, sessionAddress };
