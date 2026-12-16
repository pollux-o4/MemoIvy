import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { describe, expect, test } from 'vitest';
import { launch, quit, rendererUrl, settle, windowWith } from './support/app';

describe('캔버스 카드·연결', () => {
  test('PERF-001 · 인스펙터 소개 입력이 포커스를 잃기 전에도 카드에 실시간 반영되고 유지된다', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: '캔버스 열기' }).first().click();
    const canvas = await windowWith(app, '.canvas-screen');
    await canvas.getByRole('button', { name: 'New' }).click();
    await canvas.getByRole('menuitem', { name: /프로젝트/ }).click();
    const intro = canvas.getByRole('textbox', { name: '프로젝트 소개' });
    await intro.click();
    await intro.pressSequentially('실시간 소개 반영');
    // 포커스는 그대로 두고 카드가 따라오는지만 본다.
    await expect.poll(() => canvas.locator('[data-note-id]').filter({ hasText: '실시간 소개 반영' }).count()).toBeGreaterThan(0);
    await expect.poll(() => intro.textContent()).toBe('실시간 소개 반영');
    if (process.env.E2E_SHOT) await canvas.screenshot({ path: process.env.E2E_SHOT });
    // 이름이 빈 프로젝트라도 소개가 이름으로 올라가지 않는다.
    await expect.poll(() => canvas.getByRole('textbox', { name: '프로젝트 이름' }).inputValue()).toBe('이름 없는 프로젝트');
    // 프로젝트 설명은 드로어에서 전체 메모 편집기로 열 수 있다.
    await canvas.getByRole('button', { name: '메모로 열기' }).click();
    const editor = await windowWith(app, '.editor-screen');
    await expect.poll(() => editor.locator('.cm-content').textContent()).toContain('실시간 소개 반영');
    await quit(app);

    const reopened = await launch();
    await reopened.library.getByRole('button', { name: '캔버스 열기' }).first().click();
    const again = await windowWith(reopened.app, '.canvas-screen');
    await expect.poll(() => again.getByText('실시간 소개 반영').count()).toBeGreaterThan(0);
    await quit(reopened.app);
  });

  // 회귀: 캔버스가 같은 메모의 위치만 바꿔도 메모 창 본문 저장이 충돌로 막혀 창이 닫히지 않았다.
  test('SAVE-002 · 캔버스의 위치 변경은 메모 본문 저장·닫기를 막지 않고, 본문 충돌은 선택지를 보인다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-conflict-'));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      await canvas.getByRole('button', { name: 'New' }).click();
      await canvas.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      await editor.locator('.cm-content').click();
      await editor.keyboard.type('충돌 회귀');
      await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
      const remote = (patch: { text?: string; position?: [number, number] }) => canvas.evaluate(async ({ text, position }) => {
        const bridge = window.memoivy;
        if (!bridge) throw new Error('데스크톱 bridge 없음');
        const { snapshot } = await bridge.request('snapshot') as { snapshot: { revision: number; notes: { id: string; text: string }[] } };
        const note = snapshot.notes.find((item) => item.text.startsWith('충돌 회귀'));
        if (!note) throw new Error('메모 없음');
        if (position) await bridge.request('canvas', { baseRevision: snapshot.revision, changes: [{ id: note.id, canvas: { position } }] });
        if (text) await bridge.request('update', { baseRevision: snapshot.revision, id: note.id, text });
      }, patch);
      // 입력 직후(자동저장 전) 캔버스가 위치를 바꾼다 → 본문은 그대로 저장돼야 한다.
      await editor.keyboard.type(' 본문');
      await remote({ position: [480, 320] });
      await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
      // 다른 창이 본문을 바꾸면 덮어쓰지 않고 선택지를 보인다.
      await editor.keyboard.type(' 내 초안');
      await remote({ text: '충돌 회귀 다른 창' });
      const status = editor.locator('.editor-status');
      await expect.poll(() => status.getByRole('button', { name: '여기 쓴 내용 남기기' }).isVisible()).toBe(true);
      if (process.env.MEMOIVY_SHOT) await editor.screenshot({ path: process.env.MEMOIVY_SHOT });
      await status.getByRole('button', { name: '여기 쓴 내용 남기기' }).click();
      await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
      await editor.getByRole('button', { name: '창 닫기' }).click();
      await expect.poll(() => editor.isClosed()).toBe(true);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // 회귀: 캔버스에서 새 메모를 만들고 인스펙터에 제목을 적은 뒤 메모 창에 쓰면 저장·닫기가 막혔다.
  test('SAVE-002 · 캔버스 인스펙터로 제목을 적은 새 메모도 메모 창에서 저장하고 닫을 수 있다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-title-'));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      await canvas.getByRole('button', { name: 'New' }).click();
      await canvas.getByRole('menuitem', { name: /메모/ }).click();
      const editor = await windowWith(app, '.editor-screen');
      await canvas.getByRole('textbox', { name: '메모 제목' }).fill('인스펙터 제목');
      await canvas.getByRole('textbox', { name: '메모 제목' }).press('Enter');
      await expect.poll(() => editor.locator('.cm-content').textContent()).toContain('인스펙터 제목');
      await editor.locator('.cm-content').click();
      await editor.keyboard.press('Control+End');
      await editor.keyboard.type('\n메모 창 본문');
      await expect.poll(() => editor.locator('.save-label').textContent()).toBe('저장됨');
      expect(await editor.locator('.editor-status.save-error').count()).toBe(0);
      await editor.getByRole('button', { name: '창 닫기' }).click();
      await expect.poll(() => editor.isClosed()).toBe(true);
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('CANVAS-001 · 삭제는 Ctrl+Z로 원래 id·연결 그대로 되살아나고 그 전 기록도 이어서 되돌린다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-undo-delete-'));
    const kept = 'd0000000-0000-4000-8000-000000000001';
    const removed = 'd0000000-0000-4000-8000-000000000002';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id: kept, text: '남길 메모', color: 'yellow', modified: 100, canvas: { position: [0, 0], next: [removed] } },
      { id: removed, text: '지울 메모', color: 'blue', modified: 100, canvas: { position: [400, 0], next: [] } },
    ]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      const card = (id: string) => canvas.locator(`.canvas-note[data-note-id="${id}"]`);
      await card(removed).waitFor();
      await settle(canvas);
      // 지울 메모를 옮겨 실행 취소 기록 맨 위에 그 메모의 변경을 남긴다.
      const box = await card(removed).boundingBox();
      if (!box) throw new Error('카드가 보이지 않음');
      await canvas.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await canvas.mouse.down();
      await canvas.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 6 });
      await canvas.mouse.up();
      await card(removed).click();
      await canvas.locator('.canvas-screen').press('Delete');
      await canvas.getByRole('button', { name: '삭제', exact: true }).click();
      await expect.poll(() => card(removed).count()).toBe(0);
      await canvas.locator('.canvas-screen').press('Control+z');
      await expect.poll(() => card(removed).count()).toBe(1);
      expect(await canvas.getByRole('alert').count()).toBe(0);
      const links = async () => (await canvas.evaluate(() => window.memoivy.request('snapshot'))).snapshot?.notes.find((note) => note.id === 'd0000000-0000-4000-8000-000000000001')?.canvas.next;
      await expect.poll(links).toEqual([removed]);
      // 삭제 앞의 이동 기록도 되살아난 메모에 이어서 적용된다.
      const moved = await card(removed).boundingBox();
      await canvas.locator('.canvas-screen').press('Control+z');
      await expect.poll(async () => (await card(removed).boundingBox())?.x).not.toBe(moved?.x);
      await expect.poll(() => canvas.locator('.canvas-status').textContent()).not.toContain('실패');
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('CANVAS-005 · 캔버스 손잡이 누르기: 고르기 상태에서 카드를 누르면 연결만 는다', async () => {
    const browser = await chromium.launch();
    try {
      const canvas = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1400, height: 900 } });
      await canvas.goto(`${rendererUrl}/?window=canvas`);
      await canvas.locator('.canvas-link').first().waitFor();
      const links = () => canvas.locator('.canvas-link').count();
      const cards = () => canvas.locator('[data-note-id]').count();
      const [links0, cards0] = [await links(), await cards()];
      const from = canvas.locator('[data-note-id]').filter({ hasText: '아이디어를 모으고' });
      const to = canvas.locator('[data-note-id]').filter({ hasText: '오늘의 작은 기록' });
      const center = async (locator: typeof from) => { const b = await locator.boundingBox(); if (!b) throw new Error('보이지 않는 요소'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const c = await center(from); await canvas.mouse.move(c.x, c.y);
      const h = await center(from.locator('.card-branch') as typeof from); await canvas.mouse.click(h.x, h.y);
      await expect.poll(() => canvas.locator('.canvas-pick-hint').count()).toBe(1);
      const t = await center(to); await canvas.mouse.click(t.x, t.y);
      await expect.poll(links).toBe(links0 + 1);
      expect(await cards()).toBe(cards0);
      expect(await canvas.locator('.canvas-pick-hint').count()).toBe(0);
    } finally { await browser.close(); }
  });

  test('CANVAS-005 · 캔버스 마우스 가지: 손잡이 누르기·빈 곳에 놓기·카드에 놓기', async () => {
    const { app, library } = await launch();
    await library.getByRole('button', { name: '캔버스 열기' }).first().click();
    const canvas = await windowWith(app, '.canvas-screen');
    const cards = canvas.locator('[data-note-id]');
    const ids = () => cards.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.noteId ?? ''));
    const linkCount = () => canvas.locator('.canvas-link').count();
    const before = await ids();
    await canvas.getByRole('button', { name: 'New' }).click();
    await canvas.getByRole('menuitem', { name: /메모/ }).click();
    await expect.poll(async () => (await ids()).length).toBe(before.length + 1);
    const root = (await ids()).find((id) => !before.includes(id)) ?? '';
    const card = (id: string) => canvas.locator(`[data-note-id="${id}"]`);
    const handle = (id: string) => card(id).locator('.card-branch');
    const box = async (locator: ReturnType<typeof card>) => { const found = await locator.boundingBox(); if (!found) throw new Error('보이지 않는 요소'); return found; };
    const tapHandle = async (id: string) => { await hoverCard(id); const found = await box(handle(id)); await canvas.mouse.click(found.x + found.width / 2, found.y + found.height / 2); };
    const hoverCard = async (id: string) => { const found = await box(card(id)); await canvas.mouse.move(found.x + found.width / 2, found.y + found.height / 2); };
    // 새 카드는 골라지며 인스펙터가 열리고 카메라가 따라간다. 다음 조작 전에 선택을 풀고 전체를 보이게 한 뒤 멈출 때까지 기다린다.
    const overview = async () => {
      // 선택이 없을 때 Esc는 창을 닫으므로 인스펙터가 열려 있을 때만 누른다.
      // 이름 칸에 포커스가 있으면 첫 Esc는 포커스만 푼다.
      for (let i = 0; i < 3 && await canvas.locator('.canvas-inspector').count(); i += 1) await canvas.locator('.canvas-screen').press('Escape');
      await canvas.getByRole('button', { name: '전체 보기' }).click();
      await settle(canvas);
    };
    await overview();
    // 누르기: 바로 만들지 않고 고르기 상태가 된다. Esc는 취소, 빈 곳을 누르면 그 자리에 하위 가지.
    const links0 = await linkCount();
    const hint = canvas.locator('.canvas-pick-hint');
    await tapHandle(root);
    await expect.poll(() => hint.count()).toBe(1);
    expect((await ids()).length).toBe(before.length + 1);
    await canvas.keyboard.press('Escape');
    await expect.poll(() => hint.count()).toBe(0);
    await tapHandle(root);
    // 빈 곳: 보드 자체가 맞는 점을 찾는다(카드·패널 위를 누르면 연결이나 다른 동작이 된다).
    const empty = await canvas.locator('.canvas-board').evaluate((board) => {
      const r = board.getBoundingClientRect();
      for (let y = r.top + 60; y < r.bottom - 80; y += 40) for (let x = r.left + 40; x < r.right - 40; x += 40) {
        if (document.elementFromPoint(x, y) === board) return { x, y };
      }
      throw new Error('빈 곳 없음');
    });
    await canvas.mouse.click(empty.x, empty.y);
    await expect.poll(async () => (await ids()).length).toBe(before.length + 2);
    await expect.poll(linkCount).toBe(links0 + 1);
    await expect.poll(() => hint.count()).toBe(0);
    await overview();
    // 빈 곳에 놓기: 끄는 동안 미리보기 선이 보이고, 놓은 자리에 새 가지가 생긴다.
    await hoverCard(root);
    const start = await box(handle(root));
    await canvas.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await canvas.mouse.down();
    await canvas.mouse.move(start.x + 60, start.y + 240, { steps: 8 });
    await expect.poll(() => canvas.locator('.canvas-connect-preview path').count()).toBe(1);
    await canvas.mouse.up();
    await expect.poll(async () => (await ids()).length).toBe(before.length + 3);
    await expect.poll(linkCount).toBe(links0 + 2);
    await expect.poll(() => canvas.locator('.canvas-connect-preview').count()).toBe(0);
    await overview();
    // 카드에 놓기: 새 카드 없이 연결만 는다.
    const [first, second] = (await ids()).filter((id) => !before.includes(id) && id !== root);
    await hoverCard(second);
    const from = await box(handle(second));
    const to = await box(card(first));
    await canvas.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await canvas.mouse.down();
    await canvas.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await expect.poll(() => card(first).getAttribute('class')).toContain('link-target');
    await canvas.mouse.up();
    await expect.poll(linkCount).toBe(links0 + 3);
    expect((await ids()).length).toBe(before.length + 3);
    await overview();
    await quit(app);
  });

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

  test('CANVAS-005 · 캔버스 연결선: 표본 데이터의 화살촉이 카드·프로젝트 종이 더미에 가리지 않는다', async () => {
    // 개발 표본(펼친 미리보기·프로젝트·순환·여럿→한)으로 연결선 끝을 화면에서 직접 검사한다.
    const { sampleNotes } = createRequire(import.meta.url)('../tools/dev-data/sample_notes.cjs') as { sampleNotes: (names?: string[]) => unknown[] };
    const sampleDir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-sample-'));
    writeFileSync(path.join(sampleDir, 'notes.json'), JSON.stringify(sampleNotes(['linkCases', 'linkEdgeCases'])));
    const { app, library } = await launch(sampleDir);
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
      await expect.poll(() => canvas.locator('.canvas-link path').count()).toBeGreaterThan(10);
      const checklist = canvas.getByRole('article', { name: '펼치면 길어지는 메모 카드' });
      const footerIsSeparated = () => checklist.evaluate((card) => {
        const tasks = card.querySelector('.canvas-card-meta small')?.getBoundingClientRect();
        const links = card.querySelector('footer button')?.getBoundingClientRect();
        return Boolean(tasks && links && tasks.right < links.left);
      });
      await expect.poll(footerIsSeparated).toBe(true);
      await settle(canvas);
      // 전체 보기 버튼이 실제로 카메라를 옮긴다(클릭 이벤트가 '선택만 맞추기' 인자로 새던 회귀 방지).
      const zoomOf = () => canvas.locator('.canvas-world').evaluate((item) => (item as HTMLElement).style.transform);
      const fitted = await zoomOf();
      await canvas.getByRole('button', { name: '축소', exact: true }).click();
      await expect.poll(zoomOf).not.toBe(fitted);
      await settle(canvas);
      await canvas.getByRole('button', { name: '전체 보기' }).click();
      await expect.poll(zoomOf).toBe(fitted);
      await settle(canvas);
      // 포인터가 움직여도 접힌 카드의 조작 영역은 같은 화면 좌표를 유지한다.
      const branchHandle = checklist.locator('.card-branch');
      const disclosure = checklist.locator('.preview-disclosure .disclosure');
      const clippedTask = checklist.locator('button[aria-label="펼친 미리보기 줄 4"]');
      expect(await clippedTask.evaluate((button: HTMLButtonElement) => {
        button.focus();
        return document.activeElement !== button && Boolean(button.closest('[inert]'));
      })).toBe(true);
      const controlBounds = async () => Promise.all([branchHandle.boundingBox(), disclosure.boundingBox()]);
      const restingControls = await controlBounds();
      await disclosure.hover();
      await branchHandle.hover();
      await branchHandle.evaluate(async (button) => {
        await Promise.all(button.getAnimations({ subtree: true }).map((animation) => animation.finished));
      });
      expect(await controlBounds()).toEqual(restingControls);
      expect(await disclosure.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const scale = rect.width / 28;
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const points = [[rect.left - 2 * scale, y], [rect.right + 2 * scale, y],
          [x, rect.top - 5 * scale], [x, rect.bottom + 5 * scale]];
        return points.map(([px, py]) => { const hit = document.elementFromPoint(px, py); return button.contains(hit) || hit?.className; });
      })).toEqual([true, true, true, true]);
      /**
       * 화면 안의 화살촉 끝이 카드·종이 더미 사각형 안이면 가린 것(선 층은 카드 아래라 겹치면 안 보인다).
       * 종이 더미는 pointer-events가 없어 elementFromPoint로는 못 잡으므로 사각형으로 판정한다.
       */
      const hiddenTips = () => canvas.evaluate(() => {
        const covers = [...document.querySelectorAll<HTMLElement>('.canvas-world > .canvas-note, .canvas-fan-sheet')]
          .filter((item) => getComputedStyle(item).opacity !== '0').map((item) => ({ rect: item.getBoundingClientRect(), label: item.closest('.canvas-fan') ? 'fan' : item.querySelector('h3')?.textContent ?? '' }));
        const hidden: string[] = [];
        let visible = 0;
        for (const path of document.querySelectorAll<SVGPathElement>('.canvas-link > path')) {
          const length = path.getTotalLength();
          const matrix = path.getScreenCTM();
          if (length < 2 || !matrix) continue;
          const end = path.getPointAtLength(length);
          const back = path.getPointAtLength(length - 1);
          // 화살촉 끝: 선 끝에서 진행 방향으로 marker 길이(viewBox 8-2=6 × 5.4/10 × 선 굵기)만큼.
          const reach = 6 * 0.54 * Number.parseFloat(path.getAttribute('stroke-width') ?? '1.5');
          const tip = { x: end.x + (end.x - back.x) * reach, y: end.y + (end.y - back.y) * reach };
          const x = tip.x * matrix.a + tip.y * matrix.c + matrix.e;
          const y = tip.x * matrix.b + tip.y * matrix.d + matrix.f;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
          visible += 1;
          const cover = covers.find(({ rect }) => x > rect.left + 1 && x < rect.right - 1 && y > rect.top + 1 && y < rect.bottom - 1);
          if (cover) hidden.push(`${Math.round(tip.x)},${Math.round(tip.y)} ← ${cover.label}`);
        }
        return { visible, hidden };
      });
      const atStart = await hiddenTips();
      expect(atStart.visible).toBeGreaterThan(15);
      expect(atStart.hidden).toEqual([]);
      // 펼친 미리보기: 본문을 펼친 카드도 아래 연결점이 카드 밖에 남는다.
      // 축소 화면에서는 버튼이 겹쳐 좌표 클릭이 다른 카드에 갈 수 있어 요소에 직접 누른다.
      await canvas.locator('.preview-disclosure .disclosure').evaluateAll((items) => { for (const item of items) (item as HTMLButtonElement).click(); });
      await expect.poll(() => canvas.locator('.canvas-note.is-expanded').count()).toBeGreaterThan(0);
      // 늘어나는 모션이 끝난 뒤(카드 높이가 두 번 연속 같을 때) 판정한다. 모션 중간에 보면 가림을 놓친다.
      const heightsNow = () => canvas.locator('.canvas-world > .canvas-note').evaluateAll((items) => items.map((item) => (item as HTMLElement).offsetHeight).join());
      let previous = '';
      await expect.poll(async () => { const now = await heightsNow(); const same = now === previous; previous = now; return same; }, { intervals: [150] }).toBe(true);
      expect((await hiddenTips()).hidden).toEqual([]);
      expect(await footerIsSeparated()).toBe(true);
      const firstTask = checklist.getByRole('checkbox', { name: '펼친 미리보기 줄 1', exact: true });
      const secondTask = checklist.getByRole('checkbox', { name: '펼친 미리보기 줄 2', exact: true });
      await firstTask.click();
      await expect.poll(() => firstTask.getAttribute('aria-checked')).toBe('true');
      expect(await secondTask.getAttribute('aria-checked')).toBe('false');
      expect(await checklist.locator('.canvas-card-meta').textContent()).toBe('할 일 1/8');
      expect(await checklist.getAttribute('class')).not.toContain('selected');
      await checklist.getByRole('heading').click();
      const inspectorTask = canvas.locator('.canvas-inspector').getByRole('checkbox', { name: '펼친 미리보기 줄 1', exact: true });
      await expect.poll(() => inspectorTask.getAttribute('aria-checked')).toBe('true');
      await inspectorTask.press('Space');
      await expect.poll(() => firstTask.getAttribute('aria-checked')).toBe('false');
      await secondTask.click();
      await expect.poll(() => secondTask.getAttribute('aria-checked')).toBe('true');
      const savedTask = await canvas.evaluate(async () => {
        const result = await window.memoivy?.request('snapshot');
        return result?.snapshot?.notes.find((note) => note.text.startsWith('펼치면 길어지는 메모'));
      });
      expect(savedTask?.text).toContain('- [ ] 펼친 미리보기 줄 1\n- [x] 펼친 미리보기 줄 2');
      expect(savedTask?.canvas.done).toBe(false);
      expect(app.windows().filter((page) => page.url().includes('window=note'))).toHaveLength(0);
      // 여러 부모: 가지 개요는 한 갈래 나무 + "다른 곳에서도 이어짐"으로 나머지 부모를 모두 보이고, 연결 칸은 같은 부모를 되풀이하지 않는다.
      await canvas.locator('.canvas-note', { hasText: '여러 곳에서 모이는 메모' }).click();
      await canvas.keyboard.press('Control+l');
      const linkPicker = canvas.getByRole('menu', { name: '연결할 다음 메모' });
      await linkPicker.waitFor({ state: 'visible' });
      await expect.poll(() => linkPicker.locator('[role="menuitem"]:focus').count()).toBe(1);
      await canvas.keyboard.press('Escape');
      await linkPicker.waitFor({ state: 'hidden' });
      expect(await canvas.getByRole('button', { name: '다음 메모 연결', exact: true }).evaluate((button) => button === document.activeElement)).toBe(true);
      const also = canvas.locator('.outline-also .inspector-chip');
      const dimmed = canvas.locator('.has-focus > .canvas-note:not(.in-focus)').first();
      await expect.poll(() => dimmed.evaluate((card) => getComputedStyle(card, '::after').opacity)).toBe('0.62');
      expect(await dimmed.evaluate((card) => getComputedStyle(card).opacity)).toBe('1');
      const inOutline = await canvas.locator('.inspector-outline [data-row]').count();
      await expect.poll(() => also.count()).toBeGreaterThan(0);
      expect(inOutline).toBeGreaterThan(1);
      expect(await also.count()).toBe(3); // 갈래 4개 중 나무 부모 1을 뺀 나머지
      expect(await canvas.locator('[aria-label="이전 메모"] .inspector-chip').count()).toBe(0);
      await expect.poll(() => canvas.locator('.outline-merge').textContent()).toBe('+3');
      const outlineHelp = canvas.getByRole('button', { name: '가지 개요 단축키' });
      await outlineHelp.click();
      await expect.poll(() => canvas.locator('.reveal.is-open #outline-shortcuts kbd').count()).toBe(4);
      await outlineHelp.click();
      await expect.poll(() => canvas.locator('.reveal.is-open #outline-shortcuts').count()).toBe(0);
      // 캔버스 사용법은 같은 창 안에서 열고 닫을 때 독으로 포커스를 돌려준다.
      const helpButton = canvas.getByRole('button', { name: '캔버스 사용법' });
      const windowCount = app.windows().length;
      await helpButton.click();
      const help = canvas.getByRole('dialog', { name: '단축키와 서식' });
      expect(app.windows().length).toBe(windowCount);
      // 캔버스에서 열면 캔버스 주제로 시작하고, 전체 목록은 묶음별로 접혀 있다가 펼친다.
      await expect.poll(() => help.getByRole('radio', { name: '캔버스' }).getAttribute('aria-checked')).toBe('true');
      const canvasTopic = help.getByRole('radio', { name: '캔버스' });
      const search = help.getByRole('textbox', { name: '도움말 검색' });
      const initialHelpSize = await help.boundingBox();
      const searchPosition = await search.boundingBox();
      await canvasTopic.press('ArrowLeft');
      expect(await help.getByRole('radio', { name: '메모' }).getAttribute('aria-checked')).toBe('true');
      expect(await help.boundingBox()).toEqual(initialHelpSize);
      expect(await search.boundingBox()).toEqual(searchPosition);
      await canvas.keyboard.press('ArrowRight');
      expect(await canvasTopic.getAttribute('aria-checked')).toBe('true');
      await search.focus();
      expect(await search.evaluate((input) => getComputedStyle(input).outlineStyle)).toBe('none');
      expect(await help.locator('.help-search:focus-within').count()).toBe(1);
      await search.fill('Ｃｔｒｌ ＋ Ｅｎｔｅｒ');
      const results = help.getByRole('region', { name: '검색 결과' });
      expect(await results.locator('li').count()).toBe(2);
      expect(await results.locator('.help-result-topic').allTextContents()).toEqual(['메모', '캔버스']);
      await search.fill('**글자**');
      expect(await results.locator('li').allTextContents()).toEqual(['메모굵게**글자**Ctrl+B']);
      await search.fill('Ctrl+L');
      expect(await results.locator('li').count()).toBe(1);
      expect(await results.locator('li').textContent()).toContain('다음 메모 잇기');
      await search.fill('일치하지 않는 검색어');
      await expect.poll(() => results.getByRole('status').textContent()).toBe('검색 결과가 없어요');
      await search.press('Escape');
      expect(await search.inputValue()).toBe('');
      expect(await canvasTopic.getAttribute('aria-checked')).toBe('true');
      expect(await help.boundingBox()).toEqual(initialHelpSize);
      expect(await search.boundingBox()).toEqual(searchPosition);
      expect(await help.locator('.help-basic').count()).toBe(4);
      expect(await help.locator('.help-reveal.is-open').count()).toBe(0);
      const animatedCards = () => help.locator('.help-basic').evaluateAll((cards) => cards.flatMap((card, index) =>
        card.getAnimations({ subtree: true }).some((animation) => animation instanceof CSSAnimation) ? [index] : []));
      expect(await animatedCards()).toEqual([]);
      const playbackHint = help.getByText('마우스를 올리면 재생');
      await playbackHint.waitFor({ state: 'visible' });
      expect(await help.locator('.help-demo-play:visible').count()).toBe(4);
      await help.locator('.help-basic').nth(1).hover();
      await expect.poll(animatedCards).toEqual([1]);
      await help.locator('.help-basic').nth(2).hover();
      await expect.poll(animatedCards).toEqual([2]);
      await canvasTopic.press('ArrowLeft');
      await canvas.keyboard.press('ArrowRight');
      await expect.poll(animatedCards).toEqual([]);
      await help.getByRole('heading', { name: '단축키와 서식' }).hover();
      await expect.poll(animatedCards).toEqual([]);
      await canvas.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await playbackHint.waitFor({ state: 'hidden' });
      expect(await help.locator('.help-demo-play:visible').count()).toBe(0);
      await help.locator('.help-basic').first().hover();
      expect(await animatedCards()).toEqual([]);
      await help.getByRole('button', { name: '프로젝트', exact: false }).first().click();
      await expect.poll(() => help.locator('.help-reveal.is-open .help-row').count()).toBe(5);
      if (process.env.MEMOIVY_SHOT) await canvas.screenshot({ path: process.env.MEMOIVY_SHOT, animations: 'disabled' });
      await canvas.keyboard.press('Escape');
      await help.waitFor({ state: 'hidden' });
      expect(await helpButton.evaluate((button) => button === document.activeElement)).toBe(true);
    } finally {
      await quit(app);
      rmSync(sampleDir, { recursive: true, force: true });
    }
  });
});
