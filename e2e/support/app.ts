import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, afterEach, beforeEach, inject } from 'vitest';
import { privateDisplay } from './display';
import { Evidence } from './evidence';

export const root = path.resolve(import.meta.dirname, '../..');
/** 모든 파일이 함께 쓰는 화면 서버(setup.ts). */
export const rendererUrl = inject('rendererUrl');
// Wayland 세션에서 Electron은 DISPLAY(Xvfb)를 무시하고 실제 화면에 창을 띄워 입력을 가져간다.
// mise run test:e2e 만 가상 X 화면을 보장하므로 그 밖의 실행은 거부한다.
if (process.env.MEMOIVY_HEADLESS !== '1') throw new Error('Run via `mise run test:e2e` (virtual display only).');
const { WAYLAND_DISPLAY: _wayland, ...inherited } = process.env;
// 가상 X 화면은 X11 세션이다. 상속된 XDG_SESSION_TYPE=wayland가 남으면 표시 서버 전략이 Wayland 경로를 고른다.
const screen = process.platform === 'linux' ? await privateDisplay() : undefined;
afterAll(() => screen?.close());
const headlessEnv = { ...inherited, XDG_SESSION_TYPE: 'x11', ...(screen && { DISPLAY: screen.display }) };
/** 폴더를 따로 정하지 않은 테스트가 쓰는 데이터 폴더. 테스트마다 새로 만들어 앞 테스트의 메모·설정이 다음 테스트에 남지 않는다. */
let dataDir = '';
let evidence: Evidence;
beforeEach(() => { dataDir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-')); evidence = new Evidence(); });
/** 동작 하나의 제한 시간. 테스트 예산(30초)보다 짧아, 멈추면 예산 초과 대신 멈춘 동작을 알린다. */
const ACTION_TIMEOUT_MS = 10_000;
/** 아직 끝나지 않은 앱. 테스트가 실패해도 afterEach가 정리해 다음 테스트로 번지지 않는다. */
const running = new Set<ElectronApplication>();

/** 카메라가 멈출 때까지 기다린다. 앱이 알리는 움직임 상태(data-moving)를 따르며, 방금 한 조작이 화면에 반영되도록 두 프레임을 먼저 보낸다. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.locator('.canvas-world:not([data-moving])').waitFor({ state: 'attached' });
}
/** 실행한 앱(호스트 포함)의 최근 출력. 실패한 테스트에서만 보여 준다. 줄 수를 묶어 메모리를 일정하게 유지한다. */
const APP_LOG_LINES = 200;
const appLog: string[] = [];
function captureOutput(app: ElectronApplication) {
  const keep = (chunk: Buffer) => {
    appLog.push(...chunk.toString().split('\n').filter(Boolean));
    if (appLog.length > APP_LOG_LINES) appLog.splice(0, appLog.length - APP_LOG_LINES);
  };
  app.process().stdout?.on('data', keep);
  app.process().stderr?.on('data', keep);
}
afterEach(async ({ task }) => {
  const failed = task.result?.state === 'fail';
  if (failed && appLog.length > 0) console.error(`--- 앱 출력(최근 ${APP_LOG_LINES}줄) ---\n${appLog.join('\n')}`);
  await Promise.all([...running].map(async (app) => {
    await evidence.seal(app);
    const exited = exitOf(app);
    killTree(app);
    await exited;
  }));
  evidence.finish(failed, task.id);
  appLog.length = 0;
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
/** 엔진 자식까지 끝낸다. Windows는 자식이 남으면 데이터 폴더를 지울 수 없다. */
function killTree(app: ElectronApplication) {
  const child = app.process();
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}
function exitOf(app: ElectronApplication): Promise<void> {
  const child = app.process();
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => child.once('exit', () => resolve()));
}

/**
 * 화면 움직임. 기본은 앱의 모션 줄이기 경로(CANVAS-002)로 끝 상태를 바로 보여 애니메이션 시간을 기다리지 않는다.
 * 움직임 자체를 보는 테스트는 motion: 'full'로 띄운다. CI Windows는 E2E_MOTION=full로 같은 테스트를 전체 모션에서 돌린다(OPS-003).
 */
type Motion = 'reduce' | 'full';
const DEFAULT_MOTION: Motion = process.env.E2E_MOTION === 'full' ? 'full' : 'reduce';
/** 창마다 모션 설정이 적용됐는지. Playwright가 창을 '모션 있음'으로 덮어써 Chromium 실행 옵션은 듣지 않는다. */
const motionApplied = new WeakMap<Page, Promise<void>>();
function applyMotion(page: Page, motion: Motion): Promise<void> {
  // 열리자마자 닫히는 창은 설정할 것이 없다.
  const applied = motionApplied.get(page) ?? (motion === 'reduce' ? page.emulateMedia({ reducedMotion: 'reduce' }).catch(() => undefined) : Promise.resolve());
  motionApplied.set(page, applied);
  return applied;
}

export async function launch(dir = dataDir, { args = ['--ozone-platform=x11'], env = {}, motion = DEFAULT_MOTION }: { args?: string[]; env?: Record<string, string>; motion?: Motion } = {}): Promise<{ app: ElectronApplication; library: Page }> {
  // 테스트는 문구를 한국어로 확인하므로 화면 언어를 한국어로 고정한다(#35). --lang을 직접 넘기면 그 언어로 띄운다.
  const lang = args.some((arg) => arg.startsWith('--lang=')) ? [] : ['--lang=ko'];
  // 가상 X 화면에는 GPU가 없다. 켜 두면 시작할 때마다 GPU 프로세스가 죽고 다시 뜨며, 그 사이 만든 창이 드물게 끝내 그려지지 않는다.
  const rendering = process.platform === 'linux' ? ['--disable-gpu'] : [];
  const app = await electron.launch({ args: [...lang, ...rendering, ...args, '.'], cwd: root, env: { ...headlessEnv, ...env, MEMOIVY_DATA_DIR: dir, XDG_DATA_HOME: dir, SNAP_USER_DATA: '', MEMOIVY_RENDERER_URL: rendererUrl } as Record<string, string> });
  captureOutput(app);
  running.add(app);
  void exitOf(app).then(() => running.delete(app));
  app.context().setDefaultTimeout(ACTION_TIMEOUT_MS);
  app.context().on('page', (page) => void applyMotion(page, motion));
  await evidence.record(app);
  const library = await app.firstWindow();
  await applyMotion(library, motion);
  await library.waitForSelector('.library-screen');
  return { app, library };
}
/** 사용자의 앱 종료와 같은 경로(before-quit → 초안 저장 → 엔진 flush)로 끝낸다. app.close()는 창을 하나씩 닫아 목록 창이 남는다. */
export async function quit(app: ElectronApplication) {
  await evidence.seal(app);
  const exited = exitOf(app);
  void app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('앱이 제때 종료되지 않았다')), ACTION_TIMEOUT_MS); });
  await Promise.race([exited, late]).finally(() => clearTimeout(timer));
}
/** 자기 창을 닫는 동작을 하고 닫힐 때까지 기다린다. 동작이 응답하기 전에 창이 닫히면 Playwright는 오류를 내므로, 동작의 응답이 아니라 닫힘을 결과로 본다. */
export async function closing(page: Page, action: () => Promise<void>) {
  let failure: unknown;
  await action().catch((error: unknown) => { failure = error; });
  for (const end = Date.now() + ACTION_TIMEOUT_MS; !page.isClosed(); await new Promise((r) => setTimeout(r, 50))) {
    if (Date.now() > end) throw failure ?? new Error('창이 제때 닫히지 않았다');
  }
}
export async function windowWith(app: ElectronApplication, selector: string): Promise<Page> {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    // 목록↔캔버스 전환은 원래 창을 닫으므로 닫히는 중인 페이지는 건너뛴다.
    for (const page of app.windows()) if (!page.isClosed() && await page.$(selector).catch(() => null)) { await motionApplied.get(page); return page; }
  }
  throw new Error(`no window with ${selector}`);
}
