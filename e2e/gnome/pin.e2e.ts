import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

// 검증: NOTE-001. 실제 GNOME Wayland 합성기에서만 드러나는 창 자리·깜빡임을 격리된 가상 모니터에서 확인한다(사용자 화면에 창을 띄우지 않는다).
// 창 좌표는 앱이 아니라 합성기에게 묻는다. GNOME Shell이 없는 환경(CI·Windows)은 건너뛴다.
const root = path.resolve(import.meta.dirname, '../..');
const PYTHON = '/usr/bin/python3';
const hasGnome = process.platform === 'linux'
  && ['gnome-shell', 'Xwayland', 'dbus-run-session'].every((name) => spawnSync('which', [name]).status === 0)
  && spawnSync(PYTHON, ['-c', 'import gi']).status === 0;

type Rect = { x: number; y: number; width: number; height: number };
type NoteWindow = Rect & { x11: boolean; above: boolean; focused: boolean; ordinary: boolean; solid: boolean };

/** 메모 창(크기로 구분)만 고른다. solid는 열기·닫기 애니메이션 없이 완전히 보이는 상태다. */
const NOTE_WIDTH = 404;
const NOTE_WINDOWS = `global.get_window_actors().filter((actor) => actor.meta_window.get_frame_rect().width === ${NOTE_WIDTH}).map((actor) => {
  const win = actor.meta_window; const { x, y, width, height } = win.get_frame_rect();
  return { x, y, width, height, x11: win.get_client_type() === 1, above: win.is_above(), focused: win.has_focus(), ordinary: !win.is_on_all_workspaces() && !win.skip_taskbar, solid: actor.visible && actor.opacity === 255 && actor.scale_x === 1 };
})`;

describe.skipIf(!hasGnome)('GNOME Wayland 창 고정', () => {
  let dir: string;
  let vite: ViteDevServer | undefined;
  let gnome: ChildProcess | undefined;
  let app: ElectronApplication | undefined;
  let editor: Page;
  let ask: <T>(...command: unknown[]) => Promise<T>;
  const notes = () => ask<NoteWindow[]>('eval', NOTE_WINDOWS);

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'memoivy-gnome-'));
    expect(spawnSync('cargo', ['build', '--manifest-path', 'engine/Cargo.toml', '--locked'], { cwd: root, stdio: 'inherit' }).status).toBe(0);
    vite = await createServer({ configFile: path.join(root, 'vite.config.ts'), server: { port: 0, watch: null } });
    await vite.listen(0);
    const address = vite.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Vite did not expose a test server port');

    const { WAYLAND_DISPLAY: _wayland, DISPLAY: _display, XAUTHORITY: _authority, ...inherited } = process.env;
    const runtime = path.join(dir, 'run');
    mkdirSync(runtime, { mode: 0o700 });
    const env = { ...inherited, HOME: dir, XDG_RUNTIME_DIR: runtime, XDG_CONFIG_HOME: dir, XDG_DATA_HOME: dir, XDG_CACHE_HOME: dir, XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'GNOME', GSETTINGS_BACKEND: 'memory' };
    gnome = spawn('dbus-run-session', ['--', PYTHON, path.join(import.meta.dirname, 'session.py'), dir], { env, stdio: ['pipe', 'pipe', 'ignore'] });
    const lines = createInterface({ input: gnome.stdout as NodeJS.ReadableStream })[Symbol.asyncIterator]();
    const next = async () => {
      // 같은 버스에서 깨어난 데스크톱 서비스도 표준 출력에 쓰므로 응답(JSON)만 고른다.
      for (;;) {
        const { value, done } = await lines.next();
        if (done) throw new Error('GNOME session ended');
        if (value.startsWith('{')) return JSON.parse(value);
      }
    };
    const session = await next();
    let turn: Promise<unknown> = Promise.resolve();
    ask = (...command) => {
      const answer = turn.then(async () => {
        gnome?.stdin?.write(`${JSON.stringify(command)}\n`);
        const { result, error } = await next();
        if (error) throw new Error(error);
        return result;
      });
      turn = answer.catch(() => undefined);
      return answer;
    };
    app = await electron.launch({
      args: ['--ozone-platform=wayland', '.'], cwd: root,
      colorScheme: null, // Playwright 기본값(밝게)은 주 프로세스 창에만 적용돼 호스트 창과 다른 테마로 보인다
      env: { ...env, DISPLAY: session.display, XAUTHORITY: session.xauthority, WAYLAND_DISPLAY: session.wayland, SNAP_USER_DATA: '', MEMOIVY_DATA_DIR: path.join(dir, 'data'), MEMOIVY_RENDERER_URL: `http://127.0.0.1:${address.port}` } as Record<string, string>,
    });
    const library = await app.firstWindow();
    await library.getByRole('button', { name: 'New' }).click();
    const opened = app.waitForEvent('window');
    await library.getByRole('menuitem', { name: /메모/ }).click();
    editor = await opened;
    await editor.locator('.cm-content').click();
    await editor.keyboard.type('자리를 지키는 메모');
  });

  afterAll(async () => {
    const exited = app && new Promise((resolve) => app?.process().once('exit', resolve));
    void app?.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
    await exited;
    const closed = gnome?.exitCode === null && new Promise((resolve) => gnome?.once('exit', resolve));
    gnome?.stdin?.end();
    await closed;
    await vite?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  test('Given 사용자가 옮겨 둔 메모 When 고정하고 해제하고 다시 고정 Then 창은 한 번도 움직이거나 사라지지 않는다', async () => {
    const place = { x: 1290, y: 470 };
    await expect.poll(async () => (await notes()).map((note) => note.solid)).toEqual([true]);
    await ask('eval', `global.get_window_actors().map((actor) => actor.meta_window).find((win) => win.get_frame_rect().width === ${NOTE_WIDTH}).move_frame(true, ${place.x}, ${place.y})`);
    await expect.poll(async () => (await notes())[0]).toMatchObject({ ...place, x11: false, above: false });

    const middleOf = async (name: string) => {
      const box = await editor.getByRole(name === '더보기' ? 'button' : 'menuitemcheckbox', { name }).boundingBox();
      if (!box) throw new Error(`${name} is not visible`);
      return [place.x + box.x + box.width / 2, place.y + box.y + box.height / 2] as const;
    };
    const colorAt = async () => (await ask<number[]>('pixel', place.x + NOTE_WIDTH / 4, place.y + 360)).join(); // 메뉴와 글자가 닿지 않는 곳
    // 고정 뒤 창은 호스트 프로세스에 있어 Playwright로 볼 수 없다. 같은 자리이므로 같은 화면 좌표를 누른다.
    const more = await middleOf('더보기');
    await expect.poll(() => ask('eval', '!Main.overview.visible && Main.actionMode === 1')).toBe(true);
    const before = await colorAt();
    await ask('click', ...more);
    const pin = await middleOf('항상 위에 고정');

    await ask('click', ...pin);
    const colors: string[] = [];
    const places: string[] = [];
    await expect.poll(async () => { const now = await notes(); places.push(...now.map(({ x, y }) => `${x},${y}`)); colors.push(await colorAt()); return now.map((note) => [note.x11, note.solid]); }, { interval: 10, timeout: 10_000 }).toEqual([[true, true]]);
    // 자리도 색도 처음부터 끝까지 하나다. 배경·불러오기 화면·반투명한 중간색·다른 테마가 한 번이라도 보이면 실패한다.
    for (let i = 0; i < 20; i += 1) colors.push(await colorAt());
    expect([...new Set(places)]).toEqual([`${place.x},${place.y}`]);
    expect([...new Set(colors)]).toEqual([before]);
    expect((await notes())[0]).toMatchObject({ ...place, above: true, focused: true, ordinary: true });

    for (const above of [false, true]) {
      await ask('click', ...more);
      await ask('click', ...pin);
      await expect.poll(async () => (await notes())[0].above).toBe(above);
      expect(await notes()).toMatchObject([{ ...place, x11: true, solid: true }]);
    }
    // 고정 창은 주 프로세스 테마를 실시간으로 따른다.
    await app?.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = nativeTheme.shouldUseDarkColors ? 'light' : 'dark'; });
    await expect.poll(colorAt).not.toBe(before);
  });
});
