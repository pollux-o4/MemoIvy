import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication } from 'playwright';
import { describe, expect, test } from 'vitest';
import { launch, quit, windowWith } from './support/app';
import { attachmentFile, attachmentHash } from './support/attachment';

describe('데스크톱 정합 작동 (합성 데이터 폴더)', () => {
  test('SAVE-001 · 메모 작성 → 다른 창 동기화 → 재시작 후 복원', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: 'New' }).click();
    await library.getByRole('menuitem', { name: /메모/ }).click();
    const editor = await windowWith(app, '.editor-screen');
    await editor.locator('.cm-content').click();
    await editor.keyboard.type('정합 확인 메모');
    await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
    await expect.poll(() => library.locator('.note-card').filter({ hasText: '정합 확인 메모' }).count()).toBe(1);
    await editor.keyboard.press('F1');
    const noteHelp = editor.getByRole('dialog', { name: '단축키와 서식' });
    await expect.poll(() => noteHelp.getByRole('radio', { name: '메모' }).getAttribute('aria-checked')).toBe('true');
    const narrowBounds = await noteHelp.evaluate((item) => {
      const box = item.getBoundingClientRect();
      return box.left >= 10 && box.right <= innerWidth - 10 && box.top >= 10 && box.bottom <= innerHeight - 10;
    });
    expect(narrowBounds).toBe(true);
    await editor.keyboard.press('Escape');
    await noteHelp.waitFor({ state: 'hidden' });
    await quit(app);

    const reopened = await launch();
    await expect.poll(() => reopened.library.locator('.note-card').filter({ hasText: '정합 확인 메모' }).count()).toBe(1);
    await quit(reopened.app);
  });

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

  // Wayland 경로(MEMOIVY_PIN_HOST=1로 X11에서 재현): 고정한 창만 호스트 프로세스로 옮기고, 저장 전 초안을 잃지 않으며, 종료 뒤 호스트가 남지 않는다.
  // 고정 창 호스트는 Linux XWayland 경로라 Linux에서만 검증한다(자식 프로세스 확인도 pgrep).
  test.skipIf(process.platform !== 'linux')('NOTE-001 · 고정 창은 호스트 프로세스로 옮겨지고 초안·종료 정리를 지킨다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-pin-host-'));
    const hostPids = (pid: number) => new Promise<number[]>((resolve) => {
      const ps = spawn('pgrep', ['-P', String(pid), '-f', 'memoivy-role=pin-host']);
      let out = '';
      ps.stdout.on('data', (chunk) => { out += chunk; });
      ps.on('exit', () => resolve(out.split('\n').filter(Boolean).map(Number)));
    });
    try {
      const { app, library } = await launch(dir, { env: { MEMOIVY_PIN_HOST: '1' } });
      const mainPid = app.process().pid ?? 0;
      expect(await hostPids(mainPid)).toEqual([]); // 고정 전에는 호스트를 띄우지 않는다
      await library.getByRole('button', { name: 'New' }).click();
      await library.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      await editor.locator('.cm-content').click();
      await editor.keyboard.type('고정 이동 초안');
      // 자동 저장을 기다리지 않고 바로 고정한다: 이동 전 초안 저장 경로를 검증한다.
      const started = Date.now();
      await editor.getByRole('button', { name: '더보기' }).click();
      await editor.getByRole('menuitemcheckbox', { name: '항상 위에 고정' }).click();
      await expect.poll(() => editor.isClosed()).toBe(true);
      // 성능 예산: 호스트 기동을 포함한 첫 고정 이동(가상 화면 기준 여유 있게).
      expect(Date.now() - started).toBeLessThan(5_000);
      const pins = await hostPids(mainPid);
      expect(pins.length).toBe(1);
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isAlwaysOnTop()))).toBe(false);
      await expect.poll(() => library.locator('.note-card').filter({ hasText: '고정 이동 초안' }).count()).toBe(1);
      await quit(app);
      const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      await expect.poll(() => alive(pins[0])).toBe(false); // 고아 호스트가 남지 않는다

      const reopened = await launch(dir);
      await expect.poll(() => reopened.library.locator('.note-card').filter({ hasText: '고정 이동 초안' }).count()).toBe(1);
      await quit(reopened.app);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // 파일 선택만 대신하고 나머지는 실제 IPC와 엔진으로 실행한다.
  test.each(['자동', '수동'])('DATA-001 · 이전 메모 %s 가져오기는 원본과 첨부를 보존한다', async (mode) => {
    const temp = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-import-'));
    const dir = path.join(temp, 'data');
    const source = mode === '자동' ? dir : path.join(temp, 'legacy');
    const id = 'd0000000-0000-4000-8000-000000000001';
    const filename = path.basename(attachmentFile);
    const bytes = readFileSync(attachmentFile);
    const notes = path.join(source, 'notes.json');
    const asset = path.join(source, 'assets', filename);
    const title = '이전 메모 가져오기 검증';
    const text = `${title}\n\n![가져온 첨부](asset:${attachmentHash})`;
    const original = JSON.stringify([{ id, text, color: 'blue', modified: 100 }]);
    mkdirSync(path.dirname(asset), { recursive: true });
    writeFileSync(notes, original);
    writeFileSync(asset, bytes);

    let running: ElectronApplication | undefined;
    try {
      const { app, library } = await launch(dir);
      running = app;
      if (mode === '수동') {
        await app.evaluate(({ dialog }, file) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
        }, notes);
        await library.getByRole('button', { name: '설정', exact: true }).click();
        const settings = await windowWith(app, '.settings-screen');
        await settings.getByRole('button', { name: '가져오기', exact: true }).click();
        const status = settings.getByRole('status');
        await expect.poll(() => status.textContent()).not.toMatch(/^$|가져오는 중/);
        if (await status.textContent() !== '이전 메모를 가져왔습니다.') {
          // 화면 문구만으로는 원인을 알 수 없어 같은 경로를 다시 불러 엔진 오류를 실패 메시지에 남긴다.
          const cause = await settings.evaluate(() => window.memoivy?.importLegacy().then(() => 'ok', (error: { __memoivyError?: { code?: string; message?: string } }) => `${error.__memoivyError?.code}: ${error.__memoivyError?.message}`));
          throw new Error(`가져오기 실패(${await status.textContent()}) — ${cause}`);
        }
      }
      await library.getByRole('button', { name: title, exact: true }).waitFor();
      await quit(app);
      running = undefined;

      const reopened = await launch(dir);
      running = reopened.app;
      await reopened.library.getByRole('button', { name: title, exact: true }).click();
      const editor = await windowWith(reopened.app, '.editor-screen');
      const image = editor.getByAltText('가져온 첨부');
      await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      expect(readFileSync(notes, 'utf8')).toBe(original);
      expect(readFileSync(`${notes}.memoivy-backup`, 'utf8')).toBe(original);
      expect(readFileSync(asset)).toEqual(bytes);
    } finally {
      if (running) await quit(running);
      rmSync(temp, { recursive: true, force: true });
    }
  });

  test('UI-001 · 설정의 테마·모션 선택이 열린 창 전체에 반영되고 유지된다', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: '캔버스 열기' }).first().click();
    const canvas = await windowWith(app, '.canvas-screen');
    const settingsButton = canvas.getByRole('button', { name: '설정', exact: true });
    await settingsButton.focus();
    await settingsButton.press('Enter');
    const settings = await windowWith(app, '.settings-screen');
    await settings.getByRole('radio', { name: '다크' }).click();
    await settings.getByRole('radiogroup', { name: '모션 줄이기' }).getByRole('radio', { name: '켜기' }).click();
    // 목록 창은 캔버스로 전환되며 닫혔으므로 열린 캔버스 창으로 전체 반영을 확인한다.
    await expect.poll(() => canvas.evaluate(() => [document.documentElement.classList.contains('theme-dark'), document.documentElement.dataset.motion])).toEqual([true, 'reduce']);
    // 연결선 모양은 엔진 설정으로 저장되어 오류 없이 선택 상태가 바뀐다.
    await settings.getByRole('radio', { name: '직각' }).click();
    await expect.poll(() => settings.getByRole('radio', { name: '직각' }).getAttribute('aria-checked')).toBe('true');
    expect(await settings.getByRole('alert').count()).toBe(0);
    await quit(app);

    const reopened = await launch();
    await expect.poll(() => reopened.library.evaluate(() => document.documentElement.classList.contains('theme-dark'))).toBe(true);
    await quit(reopened.app);
  });

  test('UI-003 · 운영체제 언어를 따르고, 설정에서 고른 언어가 열린 창과 다음 실행에 적용된다', async () => {
    const english = ['--ozone-platform=x11', '--lang=en-US'];
    const { app, library } = await launch(undefined, { args: english });
    expect(await library.evaluate(() => document.documentElement.lang)).toBe('en');
    await library.getByRole('button', { name: 'Open canvas' }).first().waitFor();
    await library.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = await windowWith(app, '.settings-screen');
    await settings.getByRole('radiogroup', { name: 'Language' }).getByRole('radio', { name: '한국어' }).click();
    // 고르면 열린 창이 모두 다시 그려진다.
    await expect.poll(() => library.evaluate(() => document.documentElement.lang)).toBe('ko');
    await library.getByRole('button', { name: '캔버스 열기' }).first().waitFor();
    await expect.poll(() => settings.evaluate(() => document.documentElement.lang)).toBe('ko');
    await quit(app);

    // 고른 언어는 운영체제 언어보다 우선해 다음 실행에도 남는다. 데이터 폴더가 같아야 하므로 기본 폴더를 다시 쓴다.
    const reopened = await launch(undefined, { args: english });
    expect(await reopened.library.evaluate(() => document.documentElement.lang)).toBe('ko');
    await quit(reopened.app);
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
