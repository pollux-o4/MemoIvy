import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, preview } from 'vite';
import type { TestProject } from 'vitest/node';

declare module 'vitest' { interface ProvidedContext { rendererUrl: string } }

const root = path.resolve(import.meta.dirname, '../..');

/** 엔진(증분)·화면 빌드와 화면 서버는 e2e 실행마다 한 번만 준비해 모든 파일이 나눠 쓴다. */
export default async function setup(project: TestProject) {
  // 첫 불러오기가 실행파일을 내려받는다. 파일들이 동시에 내려받으면 쓰는 중인 파일을 실행해 ETXTBSY로 실패한다.
  await import('electron');
  // 클라우드는 같은 코드로 한 번 빌드한 엔진을 모든 작업이 나눠 쓴다(ci.yml engine).
  if (process.env.E2E_ENGINE !== 'prebuilt') await new Promise<void>((resolve, reject) => spawn('mise', ['run', 'build:engine:debug'], { cwd: root, stdio: 'inherit' }).on('exit', (code) => (code ? reject(new Error('engine build failed')) : resolve())));
  // 창을 열 때마다 모듈 수백 개를 따로 받지 않도록 묶어 둔다. StrictMode 재마운트 회귀를 잡으려고 개발용 React로 빌드한다.
  const outDir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-web-'));
  const configFile = path.join(root, 'vite.config.ts');
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = 'development';
  await build({ configFile, mode: 'development', logLevel: 'warn', build: { outDir, emptyOutDir: true, minify: false } });
  process.env.NODE_ENV = NODE_ENV;
  const web = await preview({ configFile, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  const address = web.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Vite did not expose a test server port');
  project.provide('rendererUrl', `http://127.0.0.1:${address.port}`);
  return async () => {
    await web.close();
    rmSync(outDir, { recursive: true, force: true });
  };
}
