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
});
