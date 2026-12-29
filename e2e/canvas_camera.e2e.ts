import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type ElectronApplication, type Page } from 'playwright';
import { describe, expect, test } from 'vitest';
import { launch, quit, rendererUrl, settle, windowWith } from './support/app';

describe('캔버스 카메라', () => {
  test('DATA-001 · 원점에서 끌어 음수 좌표로 옮기면 새로고침 및 앱 재시작 후 유지된다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-drag-'));
    const id = 'd0000000-0000-4000-8000-000000000001';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id, text: '위치 확인 메모', color: 'yellow', modified: 1794576000, canvas: { position: [0, 0], next: [], done: false } },
    ]));
    const openCanvas = async (app: ElectronApplication, library: Page) => {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      return windowWith(app, '.canvas-screen');
    };
    const cardIn = (page: Page) => page.locator(`.canvas-note[data-note-id="${id}"]`);
    const positionIn = (page: Page) => cardIn(page).evaluate((item: HTMLElement) => [item.offsetLeft, item.offsetTop]);
    let running: ElectronApplication | undefined;
    try {
      const { app, library } = await launch(dir);
      running = app;
      const canvas = await openCanvas(app, library);
      await cardIn(canvas).waitFor();
      await settle(canvas);
      expect(await positionIn(canvas)).toEqual([0, 0]);
      const box = await cardIn(canvas).boundingBox();
      if (!box) throw new Error('카드가 보이지 않음');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await canvas.mouse.move(x, y);
      await canvas.mouse.down();
      await canvas.mouse.move(x - 80, y - 65, { steps: 8 });
      await canvas.mouse.up();

      // 저장 완료 신호는 다른 렌더러가 받은 엔진 스냅숏으로 확인한다.
      const persisted = () => canvas.evaluate(async (noteId) => {
        const result = await window.memoivy?.request('snapshot');
        return result?.snapshot?.notes.find((note) => note.id === noteId)?.canvas.position;
      }, id);
      await expect.poll(async () => (await persisted())?.every((axis) => axis < 0)).toBe(true);
      const saved = await persisted();
      await canvas.reload();
      await expect.poll(() => positionIn(canvas)).toEqual(saved);
      await quit(app);
      running = undefined;

      const reopened = await launch(dir);
      running = reopened.app;
      const restored = await openCanvas(reopened.app, reopened.library);
      await expect.poll(() => positionIn(restored)).toEqual(saved);
    } finally {
      if (running) await quit(running);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // 미리보기 창은 메모가 마운트 때 바로 있어 연결 신호 rAF가 StrictMode 재마운트 정리 중에 취소된다(Wayland 실기에서 발견).
  test('CANVAS-002 · 캔버스 휠·확대 버튼: 마운트 직후 예약한 프레임이 취소돼도 화면이 움직인다', async () => {
    const browser = await chromium.launch();
    try {
      const canvas = await browser.newPage({ locale: 'ko-KR', viewport: { width: 900, height: 600 } });
      await canvas.goto(`${rendererUrl}/?window=canvas`);
      await canvas.locator('.canvas-link').first().waitFor();
      const world = () => canvas.locator('.canvas-world').evaluate((item) => (item as HTMLElement).style.transform);
      const before = await world();
      const box = await canvas.locator('.canvas-board').boundingBox();
      await canvas.mouse.move((box?.x ?? 0) + 40, (box?.y ?? 0) + 40);
      await canvas.mouse.wheel(0, 120);
      await expect.poll(world).not.toBe(before);
      await canvas.getByRole('button', { name: '확대', exact: true }).click();
      await expect.poll(() => canvas.locator('.zoom-value').textContent()).not.toBe('100%');
      await settle(canvas);
      const anchor = async () => canvas.locator('.canvas-board').evaluate((board) => {
        const world = board.querySelector<HTMLElement>('.canvas-world');
        const transform = new DOMMatrixReadOnly(world?.style.transform);
        return { zoom: transform.a, x: (140 - transform.e) / transform.a, y: (160 - transform.f) / transform.a };
      });
      const initial = await anchor();
      const delta = initial.zoom > 1 ? 0.5 : -0.5; // 한 프레임 합계(ln 0.03)가 프레임 상한(0.06) 안쪽
      await canvas.locator('.canvas-board').evaluate((board, deltaY) => {
        const rect = board.getBoundingClientRect();
        for (let i = 0; i < 6; i += 1) board.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, ctrlKey: true, deltaY, clientX: rect.left + 140, clientY: rect.top + 160,
        }));
      }, delta);
      await expect.poll(async () => (await anchor()).zoom).toBeCloseTo(initial.zoom * Math.exp(-delta * 6 / 100), 4);
      const after = await anchor();
      expect(after.x).toBeCloseTo(initial.x, 2);
      expect(after.y).toBeCloseTo(initial.y, 2);
    } finally { await browser.close(); }
  });

  test('CANVAS-001 · 캔버스 좁은 창: 고른 카드가 인스펙터에 가리면 보이는 곳까지 옮긴다', async () => {
    const browser = await chromium.launch();
    try {
      const canvas = await browser.newPage({ locale: 'ko-KR', viewport: { width: 700, height: 600 } });
      await canvas.goto(`${rendererUrl}/?window=canvas`);
      await canvas.locator('.canvas-link').first().waitFor();
      await canvas.setViewportSize({ width: 360, height: 600 });
      const title = await canvas.locator('.canvas-header .window-title').boundingBox();
      const settings = await canvas.getByRole('button', { name: '설정', exact: true }).boundingBox();
      const create = await canvas.getByRole('button', { name: 'New' }).boundingBox();
      if (!title || !settings || !create) throw new Error('캔버스 제목 줄이 보이지 않음');
      expect(title.x + title.width).toBeLessThan(settings.x);
      expect(create.x - (settings.x + settings.width)).toBeGreaterThanOrEqual(6);
      expect(Math.abs((settings.y + settings.height / 2) - (create.y + create.height / 2))).toBeLessThan(1);
      expect(create.x + create.width).toBeLessThan(360);
      await canvas.setViewportSize({ width: 700, height: 600 });
      await settle(canvas);
      const rightmost = canvas.locator('[data-note-id]').filter({ hasText: '생각을 연결하고' });
      const inside = await rightmost.boundingBox();
      if (!inside) throw new Error('카드가 보이지 않음');
      await canvas.mouse.click(inside.x + 20, inside.y + 20);
      const gap = async () => {
        const card = await rightmost.boundingBox(); const panel = await canvas.locator('.canvas-inspector').boundingBox();
        return card && panel ? panel.x - (card.x + card.width) : Number.NEGATIVE_INFINITY;
      };
      await expect.poll(gap).toBeGreaterThanOrEqual(0);
    } finally { await browser.close(); }
  });

  test('CANVAS-001 · 좁고 낮은 캔버스에서도 펼침 버튼이 본문 위로 이동하고 카메라는 고정된다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-preview-size-'));
    const id = 'd0000000-0000-4000-8000-000000000001';
    const text = ['긴 메모', ...Array.from({ length: 32 }, (_, index) => `- [ ] 항목 ${index + 1}`)].join('\n');
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ id, text, color: 'blue', modified: 100, canvas: { position: [0, 0] } }]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      const window = await app.browserWindow(canvas);
      const card = canvas.getByRole('article', { name: '긴 메모 카드' });
      const preview = card.locator('.canvas-checklist-preview');
      const disclosure = card.locator('.preview-disclosure button');
      const camera = () => canvas.locator('.canvas-world').evaluate((world: HTMLElement) => world.style.transform);
      for (const size of [[460, 420], [980, 360], [420, 660]]) {
        await window.evaluate((win, [width, height]) => win.setSize(width, height), size);
        await expect.poll(() => canvas.evaluate(() => [innerWidth, innerHeight])).toEqual(size);
        await canvas.getByRole('button', { name: '전체 보기' }).click();
        await settle(canvas);
        const initialCamera = await camera();
        const initialButton = await disclosure.boundingBox();
        const initialCard = await card.boundingBox();
        const triggerAboveBody = () => disclosure.evaluate((button) => {
          const body = button.closest('.preview-frame')?.querySelector('.preview-list');
          return Boolean(body && button.getBoundingClientRect().bottom <= body.getBoundingClientRect().top + 1);
        });
        await disclosure.click();
        await expect.poll(() => disclosure.getAttribute('aria-expanded')).toBe('true');
        await expect.poll(() => preview.evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
        await expect.poll(triggerAboveBody).toBe(true);
        expect((await card.boundingBox())?.y).toBe(initialCard?.y);
        expect(await disclosure.evaluate((button) => document.activeElement === button)).toBe(true);
        expect(await camera()).toBe(initialCamera);
        await preview.hover({ position: { x: 30, y: 20 } });
        await canvas.mouse.wheel(0, 250);
        await expect.poll(() => preview.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
        expect(await camera()).toBe(initialCamera);
        await disclosure.press('Space');
        await expect.poll(() => disclosure.getAttribute('aria-expanded')).toBe('false');
        await expect.poll(() => preview.evaluate((list) => list.scrollTop)).toBe(0);
        await expect.poll(() => disclosure.boundingBox()).toEqual(initialButton);
      }
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
