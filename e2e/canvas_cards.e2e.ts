import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { launch, quit, settle, windowWith } from './support/app';

describe('캔버스 카드', () => {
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
});
