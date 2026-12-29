import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { describe, expect, test } from 'vitest';
import { launch, quit, settle, windowWith } from './support/app';

/** 보드 안에 온전히 들어온 카드 수. */
const cardsInside = (canvas: Page) => canvas.locator('.canvas-board').evaluate((board) => {
  const area = board.getBoundingClientRect();
  return [...board.querySelectorAll('.canvas-note')].map((card) => card.getBoundingClientRect())
    .filter((card) => card.left >= area.left && card.top >= area.top && card.right <= area.right && card.bottom <= area.bottom).length;
});

describe('캔버스 보기', () => {
  // 큰 보드에서 나갈 때 보던 배율과 위치를 복원한다.
  test('PROJECT-001 · 프로젝트 복귀 시 이전 캔버스 위치와 확대율을 복원한다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-scope-camera-'));
    const project = 'd0000000-0000-4000-8000-000000000001';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id: project, text: '복귀 프로젝트', color: 'yellow', modified: 100, canvas: { project: true, position: [170, 130] } },
      { id: 'd0000000-0000-4000-8000-000000000002', text: '내부 메모', color: 'blue', modified: 100, canvas: { parent: project, position: [400, 200] } },
      { id: 'd0000000-0000-4000-8000-000000000003', text: '멀리 있는 메모', color: 'blue', modified: 100, canvas: { position: [2400, 1800] } },
    ]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기', exact: true }).click();
      const canvas = await windowWith(app, '.canvas-screen');
      const camera = () => canvas.locator('.canvas-world').evaluate((world) => {
        const matrix = new DOMMatrix(getComputedStyle(world).transform);
        return [matrix.a, matrix.e, matrix.f];
      });
      const [fitted] = await camera();
      await canvas.getByRole('button', { name: '축소', exact: true }).click();
      await expect.poll(async () => (await camera())[0]).toBeLessThan(fitted * 0.9);
      await settle(canvas);
      const before = await camera();
      const enter = canvas.getByRole('button', { name: '복귀 프로젝트 프로젝트 들어가기', exact: true });
      const home = canvas.getByRole('navigation', { name: '프로젝트 경로' }).getByRole('button', { name: '전체', exact: true });
      const keyboardLeave = async () => {
        const child = canvas.locator('.canvas-note').filter({ hasText: '내부 메모' });
        await child.click();
        await expect.poll(() => child.evaluate((card) => card.classList.contains('selected'))).toBe(true);
        await canvas.locator('.canvas-screen').press('Alt+ArrowUp');
        const snapshot = await canvas.evaluate(() => window.memoivy.request('snapshot'));
        expect(snapshot.snapshot?.notes.find((note) => note.text === '내부 메모')?.canvas.position).toEqual([400, 200]);
      };
      // 마우스 뒤로 버튼은 키보드 뒤로와 같은 명령이다(Playwright 마우스는 뒤로 버튼이 없어 이벤트로 보낸다).
      const mouseBack = () => canvas.evaluate(() => {
        for (const type of ['mousedown', 'mouseup']) window.dispatchEvent(new MouseEvent(type, { button: 3, bubbles: true, cancelable: true }));
      });
      for (const leave of [() => home.click(), keyboardLeave, mouseBack]) {
        await enter.click();
        await canvas.locator('.canvas-note').getByText('내부 메모', { exact: true }).waitFor();
        await settle(canvas);
        await leave();
        await expect.poll(() => home.getAttribute('aria-current')).toBe('page');
        await expect.poll(async () => (await camera()).map((value, index) => Math.abs(value - before[index]) < (index === 0 ? 0.005 : 1))).toEqual([true, true, true]);
        await expect.poll(() => canvas.locator(`.canvas-note.selected[data-note-id="${project}"]`).count()).toBe(1);
        await settle(canvas);
      }
      // 최상위에서 뒤로 가면 들어왔던 목록으로 돌아가고 캔버스는 닫힌다.
      await mouseBack();
      await windowWith(app, '.library-screen');
      await expect.poll(() => app.windows().filter((page) => !page.isClosed() && page.url().includes('window=canvas')).length).toBe(0);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // 처음에는 전체가 보이고, 목록 왕복·재시작 뒤에는 단계별로 보던 화면이 이어진다(#31).
  test('PROJECT-001 · 캔버스를 열면 전체를 맞추고 보던 화면을 이어 연다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-start-view-'));
    const project = 'd1000000-0000-4000-8000-000000000001';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id: project, text: '먼 프로젝트', color: 'yellow', modified: 100, canvas: { project: true, position: [3000, 2000] } },
      { id: 'd1000000-0000-4000-8000-000000000002', text: '바깥 메모', color: 'blue', modified: 100, canvas: { position: [4200, 2600] } },
      { id: 'd1000000-0000-4000-8000-000000000003', text: '안쪽 메모', color: 'blue', modified: 100, canvas: { parent: project, position: [5000, 900] } },
    ]));
    let { app, library } = await launch(dir);
    const openCanvas = async () => {
      await library.getByRole('button', { name: '캔버스 열기', exact: true }).click();
      const canvas = await windowWith(app, '.canvas-screen');
      await canvas.locator('.canvas-note').first().waitFor();
      return canvas;
    };
    /** 화면 한가운데의 보드 좌표와 배율. */
    const view = (canvas: Page) => canvas.locator('.canvas-world').evaluate((world) => {
      const { a, e, f } = new DOMMatrix(getComputedStyle(world).transform);
      const board = document.querySelector('.canvas-board')?.getBoundingClientRect() as DOMRect;
      return [a, (board.width / 2 - e) / a, (board.height / 2 - f) / a];
    });
    const near = (now: number[], before: number[]) => now.every((value, index) => Math.abs(value - before[index]) < (index === 0 ? 0.005 : 2));
    const move = async (canvas: Page) => {
      await canvas.getByRole('button', { name: '축소', exact: true }).click();
      await settle(canvas);
      await canvas.locator('.canvas-board').hover();
      await canvas.mouse.wheel(0, 120);
      await settle(canvas);
      return view(canvas);
    };
    const enter = async (canvas: Page) => {
      await canvas.getByRole('button', { name: '먼 프로젝트 프로젝트 들어가기', exact: true }).click();
      await canvas.locator('.canvas-note').getByText('안쪽 메모', { exact: true }).waitFor();
      await settle(canvas);
    };
    try {
      let canvas = await openCanvas();
      expect(await cardsInside(canvas)).toBe(2);
      const root = await move(canvas);
      await enter(canvas);
      expect(await cardsInside(canvas)).toBe(1);
      const inner = await move(canvas);
      // 저장을 기다리지 않고 바로 목록으로 간다(창을 닫는 순간에도 남아야 한다).
      await canvas.getByRole('button', { name: '메모 목록', exact: true }).click();
      library = await windowWith(app, '.library-screen');
      canvas = await openCanvas();
      expect(await view(canvas)).toSatisfy((now: number[]) => near(now, root));
      await quit(app);
      ({ app, library } = await launch(dir));
      canvas = await openCanvas();
      expect(await view(canvas)).toSatisfy((now: number[]) => near(now, root));
      await enter(canvas);
      expect(await view(canvas)).toSatisfy((now: number[]) => near(now, inner));
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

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
      await canvas.getByRole('button', { name: '메모 목록', exact: true }).click();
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
