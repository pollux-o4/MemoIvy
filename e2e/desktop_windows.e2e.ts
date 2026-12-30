import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { launch, quit, windowWith } from './support/app';

describe('데스크톱 창', () => {
  // 창이 늘어도 렌더러 프로세스는 하나를 함께 쓴다(메모리 상한).
  test('NOTE-001 · 여러 메모 창이 렌더러 프로세스 하나를 함께 쓴다', async () => {
    const { app, library } = await launch();
    try {
      for (let i = 0; i < 3; i += 1) {
        await library.getByRole('button', { name: 'New' }).click();
        await library.getByRole('menuitem', { name: /메모/ }).click();
      }
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(4);
      const renderers = await app.evaluate(({ BrowserWindow }) => new Set(BrowserWindow.getAllWindows().map((win) => win.webContents.getOSProcessId())).size);
      expect(renderers).toBe(1);
    } finally {
      await quit(app);
    }
  });

  test('NOTE-001 · 메모 창에서 항상 위에 고정을 켜고 끌 수 있다', async () => {
    const { app, library } = await launch();
    try {
      await library.getByRole('button', { name: 'New' }).click();
      await library.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      const isPinned = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isAlwaysOnTop()));

      expect(await isPinned()).toBe(false);
      await editor.getByRole('button', { name: '더보기' }).click();
      await editor.getByRole('menuitemcheckbox', { name: '항상 위에 고정' }).click();

      await expect.poll(isPinned).toBe(true);
      const pinnedClass = () => editor.locator('.editor-screen.is-pinned').count();
      await expect.poll(pinnedClass).toBe(1);

      await editor.getByRole('button', { name: '더보기' }).click();
      const pinItem = editor.getByRole('menuitemcheckbox', { name: '항상 위에 고정' });
      await expect.poll(() => pinItem.getAttribute('aria-checked')).toBe('true');
      await pinItem.click();
      await expect.poll(isPinned).toBe(false);
      await expect.poll(pinnedClass).toBe(0);
    } finally {
      await quit(app);
    }
  });

  // Wayland 경로(MEMOIVY_PIN_HOST=1로 X11에서 재현): 메모 창은 호스트 프로세스 하나에 뜨고, 호스트가 죽으면 메모를 다시 열며, 종료 뒤 호스트가 남지 않는다.
  // 메모 창 호스트는 Linux XWayland 경로라 Linux에서만 검증한다(자식 프로세스 확인도 pgrep). 자리·고정·초안은 e2e/gnome이 확인한다.
  test.skipIf(process.platform !== 'linux')('NOTE-001 · 메모 창은 호스트 프로세스에 뜨고 비정상 종료에서 되살아나며 고아를 남기지 않는다', async () => {
    const hostPids = (pid: number) => new Promise<number[]>((resolve) => {
      const ps = spawn('pgrep', ['-P', String(pid), '-f', 'memoivy-role=pin-host']);
      let out = '';
      ps.stdout.on('data', (chunk) => { out += chunk; });
      ps.on('exit', () => resolve(out.split('\n').filter(Boolean).map(Number)));
    });
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const { app, library } = await launch(undefined, { env: { MEMOIVY_PIN_HOST: '1' } });
    const mainPid = app.process().pid ?? 0;
    const localWindows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await library.getByRole('button', { name: 'New' }).click();
    await library.getByRole('menuitem', { name: /메모/ }).click();
    await expect.poll(() => library.locator('.note-card').count()).toBe(1);
    const [host] = await hostPids(mainPid);
    expect(await localWindows()).toBe(1); // 목록만 주 프로세스에 있다
    process.kill(host, 'SIGKILL');
    await windowWith(app, '.editor-screen');
    await library.getByRole('button', { name: 'New' }).click();
    await library.getByRole('menuitem', { name: /메모/ }).click();
    await expect.poll(() => hostPids(mainPid).then((pids) => pids.length)).toBe(1);
    expect(await localWindows()).toBe(2);
    const [next] = await hostPids(mainPid);
    await quit(app);
    await expect.poll(() => alive(next)).toBe(false);
  });

  // 입력 칸은 캔버스 단축키를 막으므로 입력 중에도 닫히고 글이 남는지 함께 본다.
  test('KEY-001 · 캔버스에서 제목을 고치다 Ctrl+W를 누르면 저장하고 목록으로 돌아가며 목록도 Ctrl+W로 닫힌다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-close-'));
    const id = 'd0000000-0000-4000-8000-0000000000c1';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ id, text: '원래 제목', color: 'yellow', modified: 1 }]));
    const { app, library } = await launch(dir);
    const exited = new Promise((resolve) => app.process().once('exit', resolve));
    try {
      await library.evaluate(() => window.memoivy?.openWindow('canvas'));
      const canvas = await windowWith(app, '.canvas-screen');
      await canvas.locator(`[data-note-id="${id}"]`).click();
      await canvas.getByRole('textbox', { name: '메모 제목' }).fill('고친 제목');
      await canvas.keyboard.press('Control+w').catch(() => undefined); // 키를 떼기 전에 창이 닫힐 수 있다. 결과는 아래에서 확인한다
      const back = await windowWith(app, '.library-screen');
      await expect.poll(() => canvas.isClosed()).toBe(true);
      await back.locator('.note-card').filter({ hasText: '고친 제목' }).waitFor();
      await back.locator('#library-search').click();
      await back.keyboard.press('Control+w').catch(() => undefined);
      await exited;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('NOTE-001 · 마지막 메모·캔버스 창을 닫을 때만 메모 목록으로 돌아간다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-close-canvas-'));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      await expect.poll(() => library.isClosed()).toBe(true);
      // 캔버스가 남아 있으면 메모 창을 닫아도 목록이 뜨지 않는다.
      await canvas.getByRole('button', { name: 'New' }).click();
      await canvas.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      await editor.getByRole('button', { name: '창 닫기' }).click();
      await expect.poll(() => editor.isClosed()).toBe(true);
      const libraryVisible = () => app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().includes('window=library')));
      expect(await libraryVisible()).toBe(false);
      // 메모가 남아 있으면 캔버스를 닫아도 목록이 뜨지 않고, 마지막 메모를 닫으면 뜬다.
      await canvas.evaluate(async () => {
        const bridge = window.memoivy;
        if (!bridge) throw new Error('데스크톱 bridge 없음');
        const { snapshot } = await bridge.request('snapshot') as { snapshot: { notes: { id: string }[] } };
        await bridge.openNote(snapshot.notes[0].id);
      });
      const last = await windowWith(app, '.editor-screen');
      // OS 닫기(Alt+F4)도 닫기 버튼과 같은 경로를 지난다.
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('window=canvas'))?.close());
      await expect.poll(() => canvas.isClosed()).toBe(true);
      expect(await libraryVisible()).toBe(false);
      await last.getByRole('button', { name: '창 닫기' }).click();
      const again = await windowWith(app, '.library-screen');
      await expect.poll(() => last.isClosed()).toBe(true);
      expect(again.isClosed()).toBe(false);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('NOTE-001 · 메모 창의 이동 메뉴는 펼쳐져 캔버스나 메모 목록으로 보낸다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-note-nav-'));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: 'New' }).click();
      await library.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      // 마우스: 펼친 메뉴에 두 갈래가 모두 보이고, 캔버스를 고르면 메모 창은 남긴 채 목록 자리를 캔버스가 차지한다.
      await editor.getByRole('button', { name: '이동' }).click();
      const toCanvas = editor.getByRole('menuitem', { name: '캔버스', exact: true });
      const toLibrary = editor.getByRole('menuitem', { name: '메모 목록' });
      await expect.poll(() => Promise.all([toCanvas.isVisible(), toLibrary.isVisible()])).toEqual([true, true]);
      await toCanvas.click();
      const canvas = await windowWith(app, '.canvas-screen');
      // 목록과 캔버스는 홈 자리 하나를 나눠 쓴다.
      await expect.poll(() => library.isClosed()).toBe(true);
      expect(editor.isClosed()).toBe(false);
      // 키보드: 메뉴가 첫 항목에 포커스를 준 뒤에 화살표로 옮겨야 입력이 메뉴에 닿는다.
      await editor.getByRole('button', { name: '이동' }).click();
      await expect.poll(() => toCanvas.evaluate((node) => node === document.activeElement)).toBe(true);
      await editor.keyboard.press('ArrowDown');
      await expect.poll(() => toLibrary.evaluate((node) => node === document.activeElement)).toBe(true);
      await editor.keyboard.press('Enter');
      await windowWith(app, '.library-screen');
      await expect.poll(() => canvas.isClosed()).toBe(true);
      expect(editor.isClosed()).toBe(false);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
