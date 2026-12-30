import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { launch, quit, settle, windowWith } from './support/app';

describe('캔버스 키보드 가지', () => {
  test('CANVAS-005 · 캔버스 마인드맵: Tab·Enter 가지, 가지 개요, 실행 취소, 프로젝트 미리보기', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: '캔버스 열기' }).first().click();
    const canvas = await windowWith(app, '.canvas-screen');
    const cards = canvas.locator('[data-note-id]');
    const ids = () => cards.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.noteId ?? ''));
    const before = await ids();
    await canvas.getByRole('button', { name: 'New' }).click();
    await canvas.getByRole('menuitem', { name: /메모/ }).click();
    await expect.poll(async () => (await ids()).length).toBe(before.length + 1);
    const root = (await ids()).find((id) => !before.includes(id)) ?? '';
    const card = (id: string) => canvas.locator(`[data-note-id="${id}"]`);
    // 카드를 눌러 고른 뒤, 이름 칸 같은 입력에서 포커스가 빠질 때까지 기다린다. 그 전에 누른 키는 입력이 먹는다.
    const select = async (id: string) => {
      await settle(canvas);
      await card(id).click();
      await expect.poll(() => canvas.evaluate(() => !document.activeElement?.matches('input, textarea, [contenteditable="true"]'))).toBe(true);
    };
    const outlineDepths = () => canvas.locator('.inspector-outline li').evaluateAll((items) => items.map((item) => (item as HTMLElement).style.getPropertyValue('--depth')));

    // Tab: 하위 가지를 만들고 바로 이름 칸에 포커스한다.
    await select(root);
    await canvas.keyboard.press('Tab');
    await expect.poll(async () => (await ids()).length).toBe(before.length + 2);
    await expect.poll(() => canvas.evaluate(() => document.activeElement?.classList.contains('inspector-title'))).toBe(true);
    const child = (await ids()).find((id) => !before.includes(id) && id !== root) ?? '';
    // Enter: 같은 부모의 형제. 부모 없는 카드의 Enter는 그대로 열기라 자식 카드에서 누른다.
    await select(child);
    await canvas.keyboard.press('Enter');
    await expect.poll(async () => (await ids()).length).toBe(before.length + 3);
    await expect.poll(outlineDepths).toEqual(['0', '1', '1']);
    // 가지 개요 들여쓰기: 두 번째 가지를 첫 가지 아래로.
    await canvas.locator('.inspector-outline button').nth(2).focus();
    await canvas.keyboard.press('Tab');
    await expect.poll(outlineDepths).toEqual(['0', '1', '2']);
    await canvas.keyboard.press('Shift+Tab');
    await expect.poll(outlineDepths).toEqual(['0', '1', '1']);
    // 위 형제가 없는 첫 가지: Tab은 아무것도 바꾸지 않고 포커스도 그 자리에 둔다.
    const firstBranch = canvas.locator('.inspector-outline button').nth(1);
    await firstBranch.focus();
    await canvas.keyboard.press('Tab');
    await expect.poll(outlineDepths).toEqual(['0', '1', '1']);
    await expect.poll(() => firstBranch.evaluate((item) => item === document.activeElement)).toBe(true);
    await expect.poll(() => canvas.locator('.inspector-outline').locator('xpath=..').locator('.inspector-hint').textContent()).toBe('위에 같은 단계 항목이 없어요');
    // 마인드맵 배치 후 실행 취소로 원위치.
    await select(root);
    const placed = await card(child).evaluate((item) => item.style.cssText);
    await canvas.keyboard.press('Alt+m');
    await canvas.keyboard.press('Control+z');
    await expect.poll(() => card(child).evaluate((item) => item.style.cssText)).toBe(placed);
    // 하위 메모 수는 정보로 남고, 종이 더미는 호버와 키보드 포커스로 미리 본다.
    await select(child);
    await canvas.keyboard.press('Alt+g');
    const project = canvas.locator('.canvas-note.project').filter({ hasText: '메모 1개' }).last();
    expect(await project.locator('.canvas-project-meta button').count()).toBe(0);
    const fanTitleOpacity = () => project.evaluate((item) => {
      const title = item.nextElementSibling?.querySelector('.canvas-fan-title');
      return title ? getComputedStyle(title).opacity : null;
    });
    await project.hover();
    await expect.poll(fanTitleOpacity).toBe('1');
    await canvas.getByRole('button', { name: '전체 보기' }).hover();
    await expect.poll(fanTitleOpacity).toBe('0');
    await project.locator('button').first().focus();
    await canvas.keyboard.press('Shift+Tab');
    await expect.poll(fanTitleOpacity).toBe('1');
    // 보이는 입구: 인스펙터의 하위 가지 버튼도 Tab과 같이 가지를 만든다(화면이 새 가지로 옮겨 가므로 마지막에 둔다).
    await select(root);
    const count = (await ids()).length;
    await canvas.locator('.canvas-inspector').getByRole('button', { name: /하위 가지/ }).click();
    await expect.poll(async () => (await ids()).length).toBe(count + 1);
    await quit(app);
  });

  // 회귀: 저장 중에 누른 Tab·Enter·Alt+G를 버려, 가지가 생기지 않거나 Enter가 메모 창을 열었다.
  test('CANVAS-005 · 저장 중에 누른 가지·묶기 키는 저장이 끝난 뒤 실행된다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-while-saving-'));
    const parent = 'd0000000-0000-4000-8000-000000000001';
    const child = 'd0000000-0000-4000-8000-000000000002';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id: parent, text: '부모', color: 'yellow', modified: 100, canvas: { position: [0, 0], next: [child] } },
      { id: child, text: '자식', color: 'blue', modified: 100, canvas: { position: [400, 0], next: [] } },
    ]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      const cards = canvas.locator('[data-note-id]');
      /** 화살표로 저장을 시작하고, 엔진 응답이 끼어들 수 없는 같은 차례 안에서 다음 키를 누른다. */
      const pressWhileSaving = async (key: string, altKey = false) => {
        await settle(canvas);
        await canvas.locator(`[data-note-id="${child}"]`).click();
        await canvas.locator('.canvas-inspector').waitFor();
        await canvas.locator('.canvas-screen').evaluate(async (screen, next) => {
          const press = (init: KeyboardEventInit) => screen.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
          press({ key: 'ArrowDown' });
          for (let i = 0; i < 20; i += 1) await Promise.resolve();
          press(next);
        }, { key, altKey });
      };
      await pressWhileSaving('Enter');
      await expect.poll(() => cards.count()).toBe(3);
      await pressWhileSaving('Tab');
      await expect.poll(() => cards.count()).toBe(4);
      expect(app.windows().length).toBe(1);
      await pressWhileSaving('g', true);
      await expect.poll(() => canvas.locator('.canvas-note.project').count()).toBe(1);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
