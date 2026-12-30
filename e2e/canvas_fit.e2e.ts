import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { closing, launch, quit, settle, windowWith } from './support/app';
import { cardsInside } from './support/canvas';

describe('캔버스 맞춤', () => {
  // 화면 적대 검토에서 찾은 빈 화면 두 가지(#31).
  test('PROJECT-001 · 창 크기를 바꾸거나 카드 가장자리만 남겨도 다시 카드가 보인다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-lost-view-'));
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([[0, 60], [430, 60], [800, 60], [40, 400]].map((position, index) => (
      { id: `d2000000-0000-4000-8000-00000000000${index}`, text: `메모 ${index}`, color: 'blue', modified: 100, canvas: { position } }))));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기', exact: true }).click();
      let canvas = await windowWith(app, '.canvas-screen');
      await canvas.locator('.canvas-note').first().waitFor();
      const resize = (width: number, height: number) => app.evaluate(({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('window=canvas'))?.setSize(...size);
      }, [width, height] as [number, number]);
      for (const [width, height] of [[360, 600], [1000, 320], [1000, 720]]) {
        await resize(width, height);
        await expect.poll(() => cardsInside(canvas)).toBe(4);
      }
      // 아래쪽 카드의 끝만 조금 남을 때까지 위로 민다.
      await canvas.locator('.canvas-board').hover();
      for (let step = 0; step < 30; step += 1) {
        const left = await canvas.locator('.canvas-board').evaluate((board) => Math.max(...[...board.querySelectorAll('.canvas-note')].map((card) => card.getBoundingClientRect().bottom)) - board.getBoundingClientRect().top);
        if (left < 20) break;
        await canvas.mouse.wheel(0, Math.min(100, left - 10));
        await settle(canvas);
      }
      expect(await cardsInside(canvas)).toBe(0);
      await closing(canvas, () => canvas.getByRole('button', { name: '메모 목록', exact: true }).click());
      await (await windowWith(app, '.library-screen')).getByRole('button', { name: '캔버스 열기', exact: true }).click();
      canvas = await windowWith(app, '.canvas-screen');
      await canvas.locator('.canvas-note').first().waitFor();
      expect(await cardsInside(canvas)).toBe(4);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
