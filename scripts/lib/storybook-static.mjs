// 테스트 공용: 현재 코드로 Storybook 정적 빌드 → 빈 포트(127.0.0.1)에 띄운다.
// 개발 서버(감시자)는 파일 수 한계로 옛 코드를 보여 줄 수 있어 검사는 항상 새 빌드로 한다.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '../..');
// STORYBOOK_OUT으로 빌드 폴더를 나누면 여러 검사를 동시에 돌려도 서로 덮어쓰지 않는다.
const out = process.env.STORYBOOK_OUT ? resolve(process.env.STORYBOOK_OUT) : join(root, 'storybook-static');
export const bin = (name) => join(root, 'node_modules', '.bin', name);

export const run = (command, commandArgs) => new Promise((done) => {
  const child = spawn(command, commandArgs, { cwd: root, stdio: 'inherit', env: process.env });
  child.on('exit', (code, signal) => done(code ?? (signal ? 1 : 0)));
});

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

/** 빌드에 들어가는 파일. 바뀌면 다시 빌드한다. */
const INPUTS = ['frontend', '.storybook', 'desktop/window_kinds.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json'];
const STAMP = '.inputs-stamp';

/**
 * 입력 파일의 경로·크기·수정 시각으로 만든 지문. git이 추적하거나 무시하지 않는 파일만 본다(빌드 결과·node_modules 제외).
 * 내용 해시 대신 stat만 읽어 수백 개 파일도 수십 ms 안에 끝난다.
 */
function inputsStamp() {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...INPUTS], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  const hash = createHash('sha256');
  for (const file of files) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const { size, mtimeMs } = statSync(path);
    hash.update(`${file}\0${size}\0${mtimeMs}\n`);
  }
  return hash.digest('hex');
}

/**
 * build: true(항상 빌드)·false(있는 빌드 사용)·'auto'(입력이 바뀌었을 때만 빌드, 기본).
 * 반환값: { url, close }.
 */
export async function serveStorybook({ build = 'auto' } = {}) {
  const stamp = build === false ? null : inputsStamp();
  const stampFile = join(out, STAMP);
  const fresh = build === 'auto' && existsSync(join(out, 'iframe.html')) && existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp;
  if (build !== false && !fresh) {
    const code = await run(bin('storybook'), ['build', '--quiet', '-o', out]);
    if (code) process.exit(code);
    writeFileSync(stampFile, stamp);
  } else if (fresh) console.log('Storybook 입력이 그대로라 이전 빌드를 다시 씁니다.');
  if (!existsSync(join(out, 'iframe.html'))) { console.error('storybook-static가 없습니다. --no-build 없이 실행하세요.'); process.exit(1); }
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
    let file = normalize(join(out, path));
    if (!file.startsWith(out)) { response.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  // Wayland 세션에서도 브라우저 창이 사용자 화면에 뜨지 않게 한다(테스트 브라우저는 헤드리스).
  delete process.env.WAYLAND_DISPLAY;
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
