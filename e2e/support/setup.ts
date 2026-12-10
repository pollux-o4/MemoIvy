import { spawn } from 'node:child_process';
import path from 'node:path';
import { createServer } from 'vite';
import type { TestProject } from 'vitest/node';

declare module 'vitest' { interface ProvidedContext { rendererUrl: string } }

const root = path.resolve(import.meta.dirname, '../..');

/** 엔진 빌드(증분)와 화면 서버는 e2e 실행마다 한 번만 준비해 모든 파일이 나눠 쓴다. */
export default async function setup(project: TestProject) {
  // 첫 불러오기가 실행파일을 내려받는다. 파일들이 동시에 내려받으면 쓰는 중인 파일을 실행해 ETXTBSY로 실패한다.
  await import('electron');
  await new Promise<void>((resolve, reject) => spawn('cargo', ['build', '--manifest-path', 'engine/Cargo.toml', '--locked'], { cwd: root, stdio: 'inherit' }).on('exit', (code) => (code ? reject(new Error('engine build failed')) : resolve())));
  const vite = await createServer({ configFile: path.join(root, 'vite.config.ts'), server: { port: 0, watch: null } });
  await vite.listen(0);
  const address = vite.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Vite did not expose a test server port');
  project.provide('rendererUrl', `http://127.0.0.1:${address.port}`);
  return () => vite.close();
}
