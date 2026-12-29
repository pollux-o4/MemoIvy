import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const hooksDir = path.join(root, 'snap/hooks');
const localDir = path.join(root, 'snap/local');

const tempDirs: string[] = [];
const children: ChildProcess[] = [];

function makeEnv() {
  const base = mkdtempSync(path.join(tmpdir(), 'memoivy-snap-runtime-'));
  tempDirs.push(base);
  const snap = path.join(base, 'snap');
  const common = path.join(base, 'common');
  mkdirSync(path.join(snap, 'app'), { recursive: true });
  mkdirSync(path.join(snap, 'bin'), { recursive: true });
  mkdirSync(common, { recursive: true });
  cpSync(path.join(localDir, 'unpack-runtime'), path.join(snap, 'bin/unpack-runtime'));
  chmodSync(path.join(snap, 'bin/unpack-runtime'), 0o755);
  return { base, snap, common };
}

function writeApp(snap: string, body: string) {
  const app = path.join(snap, 'app/memoivy');
  writeFileSync(app, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return app;
}

function runHook(name: 'install' | 'post-refresh', env: NodeJS.ProcessEnv) {
  return spawnSync('sh', [path.join(hooksDir, name)], { env: { ...process.env, ...env }, encoding: 'utf8' });
}

function runLaunch(args: string[], env: NodeJS.ProcessEnv) {
  return spawnSync('sh', [path.join(localDir, 'launch'), ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });
}

async function waitForFile(filePath: string, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(filePath)) {
    if (Date.now() > deadline) throw new Error(`파일이 생기지 않음: ${filePath}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill('SIGKILL');
  }
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe.skipIf(process.platform !== 'linux')('snap runtime', () => {
  it('PERF-003 · Snap은 풀어 둔 사본으로 실행한다', () => {
    const { snap, common } = makeEnv();
    writeApp(snap, 'printf "%s\\n" "$0" "$@"');
    const env = { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' };

    const hook = runHook('install', env);
    expect(hook.status).toBe(0);

    const launch = runLaunch(['--test-arg'], env);
    expect(launch.status).toBe(0);
    const lines = launch.stdout.trim().split('\n');
    expect(lines[0]).toBe(path.join(common, 'runtime/1/memoivy'));
    expect(lines.slice(1)).toEqual(['--no-sandbox', '--test-arg']);
  });

  it('PERF-003 · 사본을 만들 수 없으면 원본으로 실행한다', () => {
    const { base, snap, common } = makeEnv();
    writeApp(snap, 'printf "%s\\n" "$0" "$@"');
    const fakeBin = path.join(base, 'fake-bin');
    mkdirSync(fakeBin, { recursive: true });
    writeFileSync(path.join(fakeBin, 'stat'), '#!/bin/sh\necho "0 * 4096 / 1048576"\n', { mode: 0o755 });
    const env = {
      SNAP: snap,
      SNAP_COMMON: common,
      SNAP_REVISION: '1',
      PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
    };

    const hook = runHook('install', env);
    expect(hook.status).toBe(0);
    expect(existsSync(path.join(common, 'runtime/1'))).toBe(false);

    const launch = runLaunch([], env);
    expect(launch.status).toBe(0);
    expect(launch.stdout.trim().split('\n')[0]).toBe(path.join(snap, 'app/memoivy'));
  });

  it('PERF-003 · 갱신하면 이전 개정의 사본을 지운다', () => {
    const { snap, common } = makeEnv();
    writeApp(snap, 'echo "$0"');

    expect(runHook('install', { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' }).status).toBe(0);
    expect(existsSync(path.join(common, 'runtime/1/memoivy'))).toBe(true);

    expect(runHook('post-refresh', { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '2' }).status).toBe(0);
    expect(existsSync(path.join(common, 'runtime/1'))).toBe(false);
    expect(existsSync(path.join(common, 'runtime/2/memoivy'))).toBe(true);
  });

  it('PERF-003 · 실행 중인 이전 사본은 지우지 않는다', async () => {
    const { base, snap, common } = makeEnv();
    const readyFile = path.join(base, 'ready');
    const stopFile = path.join(base, 'stop');
    writeApp(snap, `touch "${readyFile}"\nwhile [ ! -f "${stopFile}" ]; do sleep 0.05; done`);

    expect(runHook('install', { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' }).status).toBe(0);

    const launchEnv = { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' };
    const child = spawn('sh', [path.join(localDir, 'launch')], {
      env: { ...process.env, ...launchEnv },
      stdio: 'ignore',
    });
    children.push(child);
    await waitForFile(readyFile);

    expect(runHook('post-refresh', { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '2' }).status).toBe(0);
    expect(existsSync(path.join(common, 'runtime/1/memoivy'))).toBe(true);

    // 같은 리비전에서 훅이 다시 돌아도 쓰고 있는 사본을 건드리지 않는다.
    const before = readdirSync(path.join(common, 'runtime/1'));
    expect(runHook('post-refresh', launchEnv).status).toBe(0);
    expect(readdirSync(path.join(common, 'runtime/1'))).toEqual(before);

    writeFileSync(stopFile, '');
  });

  it('PERF-003 · 도중에 끊긴 사본은 실행되지 않고 다음 훅에서 치워진다', () => {
    const { snap, common } = makeEnv();
    writeApp(snap, 'echo "$0"');
    const partial = path.join(common, 'runtime/.partial');
    mkdirSync(partial, { recursive: true });
    writeFileSync(path.join(partial, 'memoivy'), '#!/bin/sh\necho partial\n', { mode: 0o755 });

    const launch = runLaunch([], { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' });
    expect(launch.status).toBe(0);
    expect(launch.stdout.trim()).toBe(path.join(snap, 'app/memoivy'));

    expect(runHook('post-refresh', { SNAP: snap, SNAP_COMMON: common, SNAP_REVISION: '1' }).status).toBe(0);
    expect(existsSync(partial)).toBe(false);
    expect(existsSync(path.join(common, 'runtime/1/memoivy'))).toBe(true);
  });
});
