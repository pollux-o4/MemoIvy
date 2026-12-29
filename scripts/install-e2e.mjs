#!/usr/bin/env node
// 클라우드 e2e 작업이 쓰는 패키지만 설치한다(OPS-003). 린트·Storybook·배포 도구를 빼면 879개가 약 80개로 준다.
// 버전은 package.json·package-lock.json을 그대로 따른다. 빠진 패키지가 있으면 e2e가 불러오는 순간 실패한다.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const E2E_TOOLS = ['@vitejs/plugin-react', 'electron', 'playwright', 'vite', 'vitest'];

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = read('package.json');
const lock = read('package-lock.json');
const devDependencies = Object.fromEntries(E2E_TOOLS.map((name) => [name, manifest.devDependencies[name]]));
Object.assign(manifest, { devDependencies });
Object.assign(lock.packages[''], { devDependencies });

if (existsSync('node_modules')) { console.error('node_modules가 이미 있습니다. 새로 내려받은 저장소에서만 실행하세요.'); process.exit(1); }
// 추적 파일을 고치지 않도록 옆 폴더에 설치한 뒤 옮긴다. 같은 드라이브라 이름만 바뀐다.
const work = mkdtempSync(path.resolve('.e2e-install-'));
try {
  writeFileSync(path.join(work, 'package.json'), JSON.stringify(manifest));
  writeFileSync(path.join(work, 'package-lock.json'), JSON.stringify(lock));
  if (existsSync('.npmrc')) cpSync('.npmrc', path.join(work, '.npmrc'));
  const { status } = spawnSync('npm ci --no-audit --no-fund', { cwd: work, stdio: 'inherit', shell: true });
  if (status !== 0) process.exitCode = status ?? 1;
  else renameSync(path.join(work, 'node_modules'), 'node_modules');
} finally { rmSync(work, { recursive: true, force: true }); }
