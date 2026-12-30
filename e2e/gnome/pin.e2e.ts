import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

// 검증: NOTE-001. 실제 GNOME Wayland 합성기에서만 드러나는 메모 창 자리·고정을 격리된 가상 모니터에서 확인한다(사용자 화면에 창을 띄우지 않는다).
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

/** 메모 창 안에서 누를 자리(창 왼쪽 위 기준, 그림자 여백 포함). 호스트 프로세스 창은 Playwright로 볼 수 없어 화면 좌표로 누른다. 어긋나면 고정 상태 확인에서 실패한다. */
const MORE = [366, 36] as const;
const PIN = [260, 79] as const;
const NOTES = [
  { id: 'd0000000-0000-4000-8000-000000000001', text: '왼쪽 위 메모', place: { x: 40, y: 60 } },
  { id: 'd0000000-0000-4000-8000-000000000002', text: '오른쪽 아래 메모', place: { x: 1490, y: 610 } },
];

describe.skipIf(!hasGnome)('GNOME Wayland 메모 창', () => {
  let dir: string;
  let vite: ViteDevServer | undefined;
  let gnome: ChildProcess | undefined;
  let app: ElectronApplication | undefined;
  let library: Page;
  let launch: () => Promise<void>;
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
    mkdirSync(path.join(dir, 'data'));
    writeFileSync(path.join(dir, 'data', 'notes.json'), JSON.stringify(NOTES.map(({ id, text }, i) => ({ id, text, color: 'yellow', modified: 100 + i }))));
    launch = async () => {
      app = await electron.launch({
        args: ['--ozone-platform=wayland', '.'], cwd: root,
        colorScheme: null, // Playwright 기본값(밝게)은 주 프로세스 창에만 적용돼 호스트 창과 다른 테마로 보인다
        env: { ...env, DISPLAY: session.display, XAUTHORITY: session.xauthority, WAYLAND_DISPLAY: session.wayland, SNAP_USER_DATA: '', MEMOIVY_DATA_DIR: path.join(dir, 'data'), MEMOIVY_RENDERER_URL: `http://127.0.0.1:${address.port}` } as Record<string, string>,
      });
      library = await app.firstWindow();
      await library.getByText(NOTES[0].text).first().waitFor();
    };
    await launch();
  });

  const close = async () => {
    const exited = app && new Promise((resolve) => app?.process().once('exit', resolve));
    void app?.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
    await exited;
  };

  afterAll(async () => {
    await close();
    const closed = gnome?.exitCode === null && new Promise((resolve) => gnome?.once('exit', resolve));
    gnome?.stdin?.end();
    await closed;
    await vite?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const place = (n: number, { x, y }: { x: number; y: number }) => ask('eval', `global.get_window_actors().map((actor) => actor.meta_window).filter((win) => win.get_frame_rect().width === ${NOTE_WIDTH}).sort((a, b) => a.get_stable_sequence() - b.get_stable_sequence())[${n}].move_frame(true, ${x}, ${y})`);
  const shape = async () => (await notes()).map(({ x, y, above }) => ({ x, y, above })).sort((a, b) => a.x - b.x);
  const press = ({ x, y }: { x: number; y: number }, [dx, dy]: readonly [number, number]) => ask('click', x + dx, y + dy);
  /** 메뉴가 화면에 그려진 뒤 누른다. */
  const togglePin = async (at: { x: number; y: number }) => {
    const pixel = () => ask<number[]>('pixel', at.x + PIN[0], at.y + PIN[1] - 14).then(String);
    const closed = await pixel();
    await press(at, MORE);
    await expect.poll(pixel).not.toBe(closed);
    await press(at, PIN);
    await expect.poll(pixel).toBe(closed);
  };

  test('Given 화면 양 끝에 둔 메모 둘 When 고정하고 해제하고 다시 고정 Then 창은 한 번도 움직이거나 색이 바뀌지 않는다', async () => {
    const [first, second] = NOTES;
    await expect.poll(() => ask('eval', '!Main.overview.visible && Main.actionMode === 1')).toBe(true);
    for (const [n, note] of NOTES.entries()) {
      await library.getByText(note.text).first().click();
      await expect.poll(async () => (await notes()).filter((win) => win.solid && win.x11).length).toBe(n + 1);
      await place(n, note.place);
    }
    await expect.poll(shape).toEqual([{ ...first.place, above: false }, { ...second.place, above: false }]);
    const colorAt = async () => (await ask<number[]>('pixel', second.place.x + NOTE_WIDTH / 4, second.place.y + 360)).join(); // 메뉴와 글자가 닿지 않는 곳
    const empty = String(await ask<number[]>('pixel', 5, 1070));
    await expect.poll(colorAt).not.toBe(empty); // 옮긴 화면이 그려진 뒤의 색
    const before = await colorAt();
    for (const above of [true, false, true]) {
      await togglePin(second.place);
      await expect.poll(shape).toEqual([{ ...first.place, above: false }, { ...second.place, above }]);
      expect(await colorAt()).toBe(before);
    }
  });

  test('Given 고정한 메모와 일반 메모 When 입력 직후 앱을 껐다 켬 Then 고정 메모는 제자리에 고정된 채 돌아오고 일반 메모는 열면 제자리에 뜬다', async () => {
    const [first, second] = NOTES;
    await press(second.place, [200, 300]);
    await ask('type', 'xxxxdraft'); // 가상 키보드는 만들어진 뒤 첫 몇 글자를 놓칠 수 있다
    await close();
    await launch();
    await expect.poll(shape).toEqual([{ ...second.place, above: true }]);
    await expect.poll(() => library.getByText('draft').count()).toBeGreaterThan(0);
    await library.getByText(first.text).first().click();
    await expect.poll(shape).toEqual([{ ...first.place, above: false }, { ...second.place, above: true }]);
  });
});
