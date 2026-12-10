import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, afterEach, expect, inject } from 'vitest';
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
/** 폴더를 따로 정하지 않은 테스트가 쓰는 파일별 데이터 폴더. 파일끼리 나눠 동시에 돌려도 섞이지 않는다. */
const dataDir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-'));
afterAll(() => rmSync(dataDir, { recursive: true, force: true }));

/** 카메라 애니메이션이 멈출 때까지 기다린다(두 번 연속 같은 transform). */
export async function settle(page: Page): Promise<void> {
  const world = () => page.locator('.canvas-world').evaluate((item) => (item as HTMLElement).style.transform);
  let previous = '';
  await expect.poll(async () => { const now = await world(); const same = now === previous; previous = now; return same; }, { intervals: [120], timeout: 5_000 }).toBe(true);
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
afterEach(({ task }) => {
  if (task.result?.state === 'fail' && appLog.length > 0) console.error(`--- 앱 출력(최근 ${APP_LOG_LINES}줄) ---\n${appLog.join('\n')}`);
  appLog.length = 0;
});

export async function launch(dir = dataDir, { args = ['--ozone-platform=x11'], env = {} }: { args?: string[]; env?: Record<string, string> } = {}): Promise<{ app: ElectronApplication; library: Page }> {
  const app = await electron.launch({ args: [...args, '.'], cwd: root, env: { ...headlessEnv, ...env, MEMOIVY_DATA_DIR: dir, XDG_DATA_HOME: dir, SNAP_USER_DATA: '', MEMOIVY_RENDERER_URL: rendererUrl } as Record<string, string> });
  captureOutput(app);
  const library = await app.firstWindow();
  await library.waitForSelector('.library-screen');
  return { app, library };
}
/** 사용자의 앱 종료와 같은 경로(before-quit → 초안 저장 → 엔진 flush)로 끝낸다. app.close()는 창을 하나씩 닫아 목록 창이 남는다. */
export async function quit(app: ElectronApplication) {
  const exited = new Promise((resolve) => app.process().once('exit', resolve));
  void app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await exited;
}
export async function windowWith(app: ElectronApplication, selector: string): Promise<Page> {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    // 목록↔캔버스 전환은 원래 창을 닫으므로 닫히는 중인 페이지는 건너뛴다.
    for (const page of app.windows()) if (!page.isClosed() && await page.$(selector).catch(() => null)) return page;
  }
  throw new Error(`no window with ${selector}`);
}
