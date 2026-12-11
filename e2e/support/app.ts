import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, afterEach, beforeEach, inject } from 'vitest';
import { privateDisplay } from './display';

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
beforeEach(() => { dataDir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-')); });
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
  if (failed) await captureWindows(task.id);
  await Promise.all([...running].map((app) => {
    const exited = exitOf(app);
    killTree(app);
    return exited;
  }));
  appLog.length = 0;
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
/** 실패한 순간의 창을 남긴다(CI가 E2E_SHOT_DIR을 산출물로 올린다). */
async function captureWindows(name: string) {
  const dir = process.env.E2E_SHOT_DIR;
  if (!dir) return;
  const pages = [...running].flatMap((app) => app.windows());
  await Promise.all(pages.map((page, i) => page.screenshot({ path: path.join(dir, `${name}-${i}.png`), timeout: 3_000 }).catch(() => undefined)));
}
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

export async function launch(dir = dataDir, { args = ['--ozone-platform=x11'], env = {} }: { args?: string[]; env?: Record<string, string> } = {}): Promise<{ app: ElectronApplication; library: Page }> {
  const app = await electron.launch({ args: [...args, '.'], cwd: root, env: { ...headlessEnv, ...env, MEMOIVY_DATA_DIR: dir, XDG_DATA_HOME: dir, SNAP_USER_DATA: '', MEMOIVY_RENDERER_URL: rendererUrl } as Record<string, string> });
  captureOutput(app);
  running.add(app);
  void exitOf(app).then(() => running.delete(app));
  app.context().setDefaultTimeout(ACTION_TIMEOUT_MS);
  const library = await app.firstWindow();
  await library.waitForSelector('.library-screen');
  return { app, library };
}
/** 사용자의 앱 종료와 같은 경로(before-quit → 초안 저장 → 엔진 flush)로 끝낸다. app.close()는 창을 하나씩 닫아 목록 창이 남는다. */
export async function quit(app: ElectronApplication) {
  const exited = exitOf(app);
  void app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('앱이 제때 종료되지 않았다')), ACTION_TIMEOUT_MS); });
  await Promise.race([exited, late]).finally(() => clearTimeout(timer));
}
export async function windowWith(app: ElectronApplication, selector: string): Promise<Page> {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    // 목록↔캔버스 전환은 원래 창을 닫으므로 닫히는 중인 페이지는 건너뛴다.
    for (const page of app.windows()) if (!page.isClosed() && await page.$(selector).catch(() => null)) return page;
  }
  throw new Error(`no window with ${selector}`);
}
