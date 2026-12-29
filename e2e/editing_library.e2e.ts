import { type Browser, chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { rendererUrl } from './support/app';

describe('메모 목록 삭제', () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(() => browser?.close());

  test('NOTE-002 · 삭제 확인이 화면 안에 보이고 수락한 뒤에만 지운다', async () => {
    const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 440, height: 740 } });
    try {
      await page.goto(rendererUrl);
      await page.locator('.note-more').first().click();
      await page.getByRole('menuitem', { name: '삭제…' }).click();
      const accept = page.getByRole('button', { name: '삭제', exact: true });
      expect(await accept.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        return x >= 0 && x < innerWidth && y >= 0 && y < innerHeight && element.contains(document.elementFromPoint(x, y));
      })).toBe(true);
      const before = await page.locator('.note-card').count();
      await accept.click();
      await expect.poll(() => page.locator('.note-card').count()).toBe(before - 1);
    } finally { await page.close(); }
  });

  test('NOTE-002 · 삭제에 실패하면 카드를 남기고 오류를 보인다', async () => {
    const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 440, height: 740 } });
    try {
      await page.addInitScript(() => {
        const snapshot = { revision: 1, savedRevision: 1, assets: [], preferences: {}, notes: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', text: '삭제 실패 보존', color: 'yellow', modified: 1, canvas: { position: null, next: [], done: false } }] };
        (window as unknown as { memoivy: unknown }).memoivy = {
          async request(op: string) { if (op === 'delete') throw new Error('삭제 저장 실패'); return { snapshot }; },
          subscribe() { return () => {}; },
          async openNote() {}, async openWindow() {}, async openExternal() {}, async importLegacy() { return {}; },
          windowAction() {}, onFlush() { return () => {}; }, onWindowState() { return () => {}; },
        };
      });
      await page.goto(rendererUrl);
      await page.locator('.note-more').click();
      await page.getByRole('menuitem', { name: '삭제…' }).click();
      await page.getByRole('button', { name: '삭제', exact: true }).click();
      await page.getByRole('alert').waitFor();
      expect(await page.getByRole('alert').textContent()).toContain('삭제 저장 실패');
      expect(await page.locator('.note-card').count()).toBe(1);
    } finally { await page.close(); }
  });
});
