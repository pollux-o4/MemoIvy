import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { launch, quit, windowWith } from './support/app';
import { attachmentFile, attachmentHash } from './support/attachment';

describe('메모 편집', () => {
  // 회귀: 저장이 끝나 dirty가 풀릴 때마다 '화면 떠남 저장'이 큐 밖에서 한 번 더 써, 부하 시 가짜 충돌을 냈다.
  test('SAVE-001 · 입력 후 멈추면 엔진 쓰기는 한 번이다(큐 밖 중복 저장 없음)', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: 'New' }).click();
    await library.getByRole('menuitem', { name: /메모/ }).click();
    const editor = await windowWith(app, '.editor-screen');
    const revision = async () => (await editor.evaluate(() => window.memoivy.request('snapshot'))).snapshot.revision as number;
    const typeAndSettle = async (text: string) => {
      await editor.keyboard.type(text);
      await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
      await new Promise((r) => setTimeout(r, 800));
    };
    await editor.locator('.cm-content').click();
    await typeAndSettle('첫 줄');
    const before = await revision();
    await typeAndSettle(' 이어 씀');
    expect(await revision() - before).toBe(1);
    await quit(app);
  });

  test('FMT-001 · 코드 펜스는 Enter로 확정할 때만 블록이 되고 아래 블록을 건드리지 않는다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-fence-'));
    const id = 'd0000000-0000-4000-8000-000000000001';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ id, text: '펜스 확인\n위 글\n```\n아래 코드\n```\n아래 글', color: 'blue', modified: 100 }]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '펜스 확인', exact: true }).click();
      const editor = await windowWith(app, '.editor-screen');
      const content = editor.locator('.cm-content');
      // 펜스 줄은 기호를 숨겨 빈 줄로 그린다.
      const codeTexts = () => content.locator('.md-code-block').allTextContents();
      await expect.poll(codeTexts).toEqual(['', '아래 코드', '']);
      await content.getByText('위 글', { exact: true }).click();
      await editor.keyboard.press('End');
      await editor.keyboard.press('Enter');
      await editor.keyboard.type('```');
      // 입력 중에는 아래 블록이 그대로이고, 새 줄은 일반 글이다.
      await expect.poll(codeTexts).toEqual(['', '아래 코드', '']);
      await editor.keyboard.press('Enter');
      await editor.keyboard.type('새 코드');
      // 커서가 든 새 블록은 펜스 기호를 드러내므로 블록 구조(두 블록 · 각 3줄)만 본다.
      await expect.poll(async () => (await codeTexts()).map((text) => text.replace(/^`{3}$/, ''))).toEqual(['', '새 코드', '', '', '아래 코드', '']);
      await expect.poll(() => content.locator('.cm-line').last().textContent()).toBe('아래 글');
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('FMT-004 · 이미지 옆 한글 조합과 후속 입력이 첨부를 보존한다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-editor-ime-'));
    const id = 'd0000000-0000-4000-8000-000000000001';
    const image = `![첨부](asset:${attachmentHash})`;
    const data = readFileSync(attachmentFile).toString('base64');
    const markdown = [
      '입력 확인', '**굵게**와 `인라인`',
      '- [ ] 실제 할 일', '  - [x] 하위 할 일',
      '```md', '- [ ] 코드 예시', '```', image,
    ].join('\n');
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ id, text: markdown, color: 'blue', modified: 100, canvas: { position: [0, 0] } }]));
    const { app, library } = await launch(dir);
    try {
      await library.evaluate(async (data) => {
        const { snapshot } = await window.memoivy.request('snapshot');
        await window.memoivy.request('importAsset', { name: '첨부.png', mime: 'image/png', data, baseRevision: snapshot?.revision });
      }, data);
      await library.getByRole('button', { name: '입력 확인', exact: true }).click();
      const editor = await windowWith(app, '.editor-screen');
      const content = editor.locator('.cm-content');
      const preview = content.locator('.cm-asset-preview img');
      await preview.waitFor({ timeout: 8_000 });
      await expect.poll(() => preview.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
      expect(await content.locator('.md-checkbox').count()).toBe(2);
      await editor.keyboard.press('Control+End');
      const input = await app.context().newCDPSession(editor);
      try {
        for (const text of ['ㅎ', '하', '한']) {
          await input.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 });
        }
        await input.send('Input.insertText', { text: '한' });
      } finally {
        await input.detach();
      }
      await expect.poll(() => content.locator('.cm-line').last().textContent()).toBe('한');
      await editor.keyboard.insertText(' 이어서 작성');
      await expect.poll(() => content.locator('.cm-line').last().textContent()).toBe('한 이어서 작성');
      await expect.poll(() => preview.count()).toBe(1);
      await expect.poll(async () => {
        const result = await library.evaluate(() => window.memoivy.request('snapshot'));
        return result.snapshot?.notes.find((note) => note.id === id)?.text;
      }, { timeout: 8_000 }).toBe(`${markdown}\n한 이어서 작성`);
      await editor.reload({ timeout: 8_000 });
      await expect.poll(() => content.locator('.cm-line').allTextContents()).toContain('한 이어서 작성');
      await expect.poll(() => preview.count()).toBe(1);
      expect(await content.locator('.md-checkbox').count()).toBe(2);
      const title = content.getByText('입력 확인', { exact: true });
      await preview.dragTo(title, { sourcePosition: { x: 40, y: 30 }, targetPosition: { x: 20, y: 2 } });
      await editor.keyboard.press('Control+Shift+m');
      await expect.poll(() => content.locator('.cm-line').first().textContent()).toBe(image);
      await editor.keyboard.press('Control+z');
      await expect.poll(() => content.locator('.cm-line').first().textContent()).toBe('입력 확인');
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
