// 배포본의 콜드·웜 시작(PERF-003)과 메모리 회수 뒤 복귀(PERF-004) 시간을 측정해 예산과 비교한다.
// 사용: node scripts/test-startup.mjs [--app=<배포 폴더>] [--only=start|resume]
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { sampleNotes } = require(path.join(root, 'tools/dev-data/sample_notes.cjs'));

/** 시작·복귀 예산(ms). PERF-003·PERF-004 기준. */
const BUDGET = { cold: 800, warm: 500, firstInput: 200, openNote: 800 };
const WARM_RUNS = 5;
const COLD_RUNS = 3;
const RESUME_ROUNDS = 3;
const TRACE_TIMEOUT_MS = 20_000;

const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice('--only='.length);
if (only && only !== 'start' && only !== 'resume') {
  console.error(`알 수 없는 --only 값: ${only} (start 또는 resume)`);
  process.exit(2);
}

if (process.platform !== 'linux') {
  console.error('이 검사는 Linux 전용입니다.');
  process.exit(2);
}

// Wayland 세션에서 Electron은 DISPLAY(Xvfb)를 무시하고 실제 화면에 창을 띄워 입력을 가져간다.
if (process.env.MEMOIVY_HEADLESS !== '1') {
  throw new Error('Run via `mise run test:startup` (virtual display only).');
}

const appArg = process.argv.find((arg) => arg.startsWith('--app='))?.slice('--app='.length);
const appDir = path.resolve(appArg ?? path.join(root, 'artifacts/installers/linux-unpacked'));
const exe = path.join(appDir, 'memoivy');
if (!existsSync(exe)) {
  console.error(`배포 폴더를 찾을 수 없습니다: ${appDir}\n먼저 \`npm run desktop:dir\`를 실행하세요.`);
  process.exit(2);
}

const { WAYLAND_DISPLAY: _wayland, ...inherited } = process.env;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];
const exited = (child) =>
  child.exitCode !== null || child.signalCode !== null
    ? Promise.resolve()
    : new Promise((resolve) => child.once('exit', resolve));

const appFiles = [];
const collectFiles = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) collectFiles(full);
    else appFiles.push(full);
  }
};
collectFiles(appDir);

/** 배포 폴더의 모든 파일 페이지 캐시를 비운다. */
const evictCache = () => {
  for (const file of appFiles) {
    spawnSync('dd', [`if=${file}`, 'iflag=nocache', 'count=0', 'status=none']);
  }
};

const activeChildren = new Set();
const activeUnits = new Set();

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  await exited(child);
  clearTimeout(timer);
}

function stopUnit(unit) {
  spawnSync('systemctl', ['--user', 'stop', `${unit}.scope`], { stdio: 'ignore' });
  activeUnits.delete(unit);
}

function cleanupSync() {
  for (const unit of [...activeUnits]) stopUnit(unit);
  for (const child of [...activeChildren]) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
}
process.on('exit', cleanupSync);

const dataDir = mkdtempSync(path.join(tmpdir(), 'memoivy-startup-'));
writeFileSync(path.join(dataDir, 'notes.json'), JSON.stringify(sampleNotes()));

const baseEnv = {
  ...inherited,
  XDG_SESSION_TYPE: 'x11',
  MEMOIVY_DATA_DIR: dataDir,
  SNAP_USER_DATA: '',
};
const baseArgs = ['--no-sandbox', '--ozone-platform=x11', '--lang=ko'];

function startApp(extraArgs = [], wrap = []) {
  const cmd = [...wrap, exe, ...baseArgs, ...extraArgs];
  const t0 = Date.now();
  const child = spawn(cmd[0], cmd.slice(1), {
    env: { ...baseEnv, MEMOIVY_STARTUP_TRACE: String(t0) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  activeChildren.add(child);
  void exited(child).then(() => activeChildren.delete(child));

  let out = '';
  const traced = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`startup-trace 시간 초과\n${out}`)), TRACE_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const match = out.match(/\[startup-trace\] (.*)\n/);
      if (match) {
        clearTimeout(timer);
        resolve(JSON.parse(match[1]));
      }
    });
    child.stderr.on('data', (chunk) => {
      out += chunk;
    });
  });
  return { child, traced };
}

function summarizeMilestones(runs) {
  const keys = Object.keys(runs[0]).filter((k) => k !== 'process' && k !== 'usable' && typeof runs[0][k] === 'number');
  return keys.map((k) => `${k} ${median(runs.map((r) => r[k])).toFixed(0)}`).join(' · ');
}

let failed = false;

function report(label, value, budget, extra = '') {
  const over = value > budget;
  failed ||= over;
  const suffix = extra ? ` · ${extra}` : '';
  const problem = over ? `  — ${value.toFixed(0)}ms > ${budget}` : '';
  console.log(`${over ? '✗' : '✓'} ${label}: ${value.toFixed(0)}ms${suffix}${problem}`);
}

async function runStartup() {
  // 준비 실행 1회
  {
    const { child, traced } = startApp();
    await traced;
    await sleep(1000);
    await stopChild(child);
  }

  const warm = [];
  for (let i = 0; i < WARM_RUNS; i++) {
    const { child, traced } = startApp();
    warm.push(await traced);
    await stopChild(child);
  }
  const warmUsable = median(warm.map((r) => r.usable));
  report(`웜 시작 (${WARM_RUNS}회 중앙값)`, warmUsable, BUDGET.warm, summarizeMilestones(warm));

  const cold = [];
  for (let i = 0; i < COLD_RUNS; i++) {
    evictCache();
    const { child, traced } = startApp();
    cold.push(await traced);
    await stopChild(child);
  }
  const coldUsable = median(cold.map((r) => r.usable));
  report(`콜드 시작 (${COLD_RUNS}회 중앙값)`, coldUsable, BUDGET.cold, summarizeMilestones(cold));
}

function checkSystemdRun() {
  const res = spawnSync('systemd-run', ['--user', '--scope', '--quiet', '--collect', 'true'], { stdio: 'ignore' });
  return res.status === 0;
}

async function runResume() {
  if (!checkSystemdRun()) {
    console.log('복귀 측정 건너뜀: systemd-run --user --scope를 사용할 수 없습니다.');
    return;
  }

  const unit = `memoivy-startup-${process.pid}`;
  const portFile = path.join(dataDir, 'electron-profile', 'DevToolsActivePort');
  rmSync(portFile, { force: true });

  const { child, traced } = startApp(
    ['--remote-debugging-port=0'],
    ['systemd-run', '--user', '--scope', '--quiet', '--collect', `--unit=${unit}`],
  );
  activeUnits.add(unit);

  let browser;
  try {
    await traced;
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
    if (!existsSync(portFile)) throw new Error('DevToolsActivePort 파일을 찾을 수 없습니다.');

    const cgRel = execFileSync('systemctl', ['--user', 'show', `${unit}.scope`, '-p', 'ControlGroup', '--value'], {
      encoding: 'utf8',
    }).trim();
    const cg = `/sys/fs/cgroup${cgRel}`;
    if (!cg.includes(unit)) {
      throw new Error(`잘못된 cgroup 경로(${cg}): ${unit}이 포함되지 않아 중단합니다.`);
    }

    const reclaimFile = path.join(cg, 'memory.reclaim');
    if (!existsSync(reclaimFile)) {
      console.log(`복귀 측정 건너뜀: memory.reclaim을 사용할 수 없습니다 (${reclaimFile}).`);
      return;
    }

    const reclaim = () => {
      for (const amt of ['400M', '200M', '100M', '50M', '20M', '20M']) {
        try {
          writeFileSync(reclaimFile, amt);
        } catch {
          // 남은 양이 적을 때 발생하는 쓰기 오류는 무시한다.
        }
      }
    };

    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const ctx = browser.contexts()[0];
    const lib = ctx.pages()[0] ?? (await ctx.waitForEvent('page'));
    await lib.waitForSelector('.library-screen');

    const painted = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(0)))));
    const openNote = async (index) => {
      const t0 = Date.now();
      const opened = ctx.waitForEvent('page');
      await lib.evaluate(async (i) => {
        const s = await window.memoivy.request('snapshot');
        await window.memoivy.openNote(s.snapshot.notes[i].id);
      }, index);
      const note = await opened;
      await note.waitForSelector('.cm-content');
      await painted(note);
      return { note, ms: Date.now() - t0 };
    };

    const { note } = await openNote(0);
    await sleep(500);
    const typeOnce = async () => {
      const t0 = Date.now();
      await note.keyboard.press('a');
      await painted(note);
      return Date.now() - t0;
    };
    let sel = 0;
    const switchTab = async () => {
      sel ^= 1;
      await lib.evaluate((i) => document.querySelectorAll('.segmented [role=tab]')[i].click(), sel);
      await painted(lib);
    };

    for (let i = 0; i < 3; i++) {
      await typeOnce();
      await switchTab();
    }

    const firstInputs = [];
    for (let r = 0; r < RESUME_ROUNDS; r++) {
      await sleep(300);
      reclaim();
      await sleep(200);
      firstInputs.push(await typeOnce());
      await switchTab();
    }
    report(`회수 뒤 첫 입력 (${RESUME_ROUNDS}회 중앙값)`, median(firstInputs), BUDGET.firstInput);

    const openTimes = [];
    for (let r = 0; r < RESUME_ROUNDS; r++) {
      await sleep(300);
      reclaim();
      await sleep(200);
      const { note: nextNote, ms } = await openNote(1);
      openTimes.push(ms);
      await nextNote.close();
    }
    report(`회수 뒤 메모 열기 (${RESUME_ROUNDS}회 중앙값)`, median(openTimes), BUDGET.openNote);
  } finally {
    await browser?.close().catch(() => undefined);
    stopUnit(unit);
    await stopChild(child);
  }
}

try {
  if (only !== 'resume') await runStartup();
  if (only !== 'start') await runResume();
} finally {
  cleanupSync();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

process.exit(failed ? 1 : 0);
