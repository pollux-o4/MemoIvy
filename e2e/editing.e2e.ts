import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { launch, quit, windowWith } from './support/app';
import { attachmentFile, attachmentHash } from './support/attachment';

describe('메모 편집·목록', () => {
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

  test('FMT-003 · 링크 미리보기 카드 유지와 인라인 주소 수정', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-link-preview-'));
    const id = 'd0000000-0000-4000-8000-000000000002';
    const text = '링크 확인\n[링크](https://example.com)\n[네이버](naver.com)\n[질병청] 말머리\n<u>밑줄</u> 끝';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ id, text, color: 'blue', modified: 100, canvas: { position: [0, 0] } }]));
    const { app, library } = await launch(dir);
    try {
      await library.getByRole('button', { name: '링크 확인', exact: true }).click();
      const editor = await windowWith(app, '.editor-screen');
      const content = editor.locator('.cm-content');
      const preview = editor.locator('.link-preview-card');
      // 주소 없는 대괄호는 링크 서식 없이 대괄호까지 글자로 남는다.
      await expect.poll(() => editor.locator('.md-link').allTextContents()).toEqual(['링크', '네이버']);
      await content.getByText('[질병청] 말머리', { exact: true }).waitFor();
      // 밑줄은 커서 밖에서 <u> 기호를 숨기고 글자에만 밑줄을 긋는다.
      await expect.poll(() => editor.locator('.md-underline').allTextContents()).toEqual(['밑줄']);
      // 태그 안쪽 글자만 골라도 Ctrl+U로 밑줄이 풀린다. 클릭하면 태그가 드러나 위치가 바뀌므로 키보드로 고른다.
      await content.getByText('밑줄', { exact: true }).click();
      await editor.keyboard.press('End');
      for (let i = 0; i < 6; i++) await editor.keyboard.press('ArrowLeft');
      for (let i = 0; i < 2; i++) await editor.keyboard.press('Shift+ArrowLeft');
      await editor.keyboard.press('Control+U');
      await expect.poll(() => editor.locator('.md-underline').count()).toBe(0);
      // 서식을 푼 뒤에도 글자 선택은 남아 선택 서식 도구 모음이 윗줄을 덮는다. Esc로 닫아 링크를 가리킬 수 있게 한다.
      await editor.locator('.md-selection-toolbar').waitFor();
      await editor.keyboard.press('Escape');
      await editor.locator('.md-selection-toolbar').waitFor({ state: 'detached' });
      await app.evaluate(({ shell }) => {
        shell.openExternal = async (url) => { process.env.MEMOIVY_TEST_OPENED_URL = url; };
      });
      for (const label of ['링크', '네이버']) {
        await content.getByText(label, { exact: true }).hover();
        await preview.getByText(label, { exact: true }).waitFor({ timeout: 3_000 });
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(await preview.getByText(label, { exact: true }).isVisible()).toBe(true);
        await preview.hover({ position: { x: 2, y: 2 } });
        // 링크 전환과 닫기 타이머가 모두 만료될 시간을 준다.
        await new Promise((resolve) => setTimeout(resolve, 450));
        expect(await preview.getByText(label, { exact: true }).isVisible()).toBe(true);
        if (label === '링크') {
          await preview.getByRole('button', { name: '열기', exact: true }).click({ timeout: 3_000 });
          await expect.poll(() => app.evaluate(() => process.env.MEMOIVY_TEST_OPENED_URL)).toBe('https://example.com');
        }
        await content.getByText('링크 확인', { exact: true }).hover();
        await preview.waitFor({ state: 'hidden' });
      }
      const editAddress = async () => {
        await content.getByText('네이버', { exact: true }).hover();
        await preview.getByRole('button', { name: '주소 수정' }).click();
        return preview.getByRole('textbox', { name: '링크 주소' });
      };
      const input = await editAddress();
      expect(await input.inputValue()).toBe('naver.com');
      await input.fill('naver.com/news');
      await content.getByText('링크 확인', { exact: true }).hover();
      await input.press('Escape');
      await preview.waitFor({ state: 'hidden' });
      expect(await (await editAddress()).inputValue()).toBe('naver.com');
      await input.fill('naver.com/news');
      await input.press('Enter');
      await preview.waitFor({ state: 'hidden' });
      await expect.poll(() => library.evaluate(async (id) => {
        const { snapshot } = await window.memoivy.request('snapshot');
        return snapshot?.notes.find((note) => note.id === id)?.text;
      }, id)).toBe(text.replace('(naver.com)', '(https://naver.com/news)').replace('<u>밑줄</u>', '밑줄'));
      await content.getByText('링크 확인', { exact: true }).hover();
      await content.getByText('네이버', { exact: true }).hover();
      await preview.getByText('naver.com/news', { exact: true }).waitFor({ timeout: 3_000 });
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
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

  test('NOTE-004 · 목록 본문은 목록 표식을 유지하고 프로젝트를 펼치면 소개의 할 일을 보여준다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-markdown-preview-'));
    const project = 'd0000000-0000-4000-8000-000000000001';
    const note = 'd0000000-0000-4000-8000-000000000002';
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      { id: 'd0000000-0000-4000-8000-000000000003', text: '최근 메모', color: 'yellow', modified: 200 },
      { id: project, text: '작업 프로젝트\n- [ ] 소개 할 일\n- [ ] 다음 할 일', color: 'yellow', modified: 100, canvas: { project: true } },
      { id: note, text: '작업 메모\n- [ ] 본문 할 일\n## 작은 제목\n  - 하위 글머리\n1. 번호 항목', color: 'blue', modified: 100, canvas: { parent: project } },
    ]));
    const { app, library } = await launch(dir);
    try {
      const window = await app.browserWindow(library);
      // 최소 너비 창: Linux 투명 창은 그림자 여백만큼 창이 크다(window_chrome SHADOW_INSET).
      const [minWidth] = await window.evaluate((win) => win.getMinimumSize());
      await window.evaluate((win, width) => win.setSize(width, 420), minWidth);
      await expect.poll(() => library.evaluate(() => [innerWidth, innerHeight])).toEqual([minWidth, 420]);
      const roots = library.getByRole('region', { name: '메모와 프로젝트' });
      await expect.poll(() => roots.locator(':scope > * .project-name, :scope > .note-card .card-title').allTextContents()).toEqual(['작업 프로젝트', '최근 메모']);
      const projectDisclosure = library.locator('.project-section > .disclosure');
      const beforeProject = await projectDisclosure.boundingBox();
      await library.getByRole('button', { name: '작업 프로젝트 펼치기' }).click();
      expect(await projectDisclosure.boundingBox()).toEqual(beforeProject);
      const intro = library.locator('.project-intro-preview');
      const tasks = intro.getByRole('checkbox');
      await tasks.first().waitFor();
      await tasks.evaluateAll((buttons) => {
        for (const button of buttons) (button as HTMLButtonElement).click();
      });
      await expect.poll(() => tasks.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-checked')))).toEqual(['true', 'true']);
      expect(await library.getByRole('alert').count()).toBe(0);

      const card = library.locator('.note-card').filter({ has: library.getByRole('button', { name: '작업 메모', exact: true }) });
      const gauge = card.getByRole('progressbar', { name: '작업 메모 진행률' });
      await expect.poll(() => gauge.getAttribute('aria-valuenow')).toBe('0');
      expect(await gauge.getAttribute('aria-valuemax')).toBe('1');
      expect(await roots.getByRole('progressbar', { name: '최근 메모 진행률' }).count()).toBe(0);
      const gaugeOffset = await gauge.evaluate((element: HTMLElement) => element.offsetTop);
      const preview = card.locator('.preview-list');
      const noteTask = preview.getByRole('checkbox', { name: '본문 할 일' });
      await noteTask.click();
      await expect.poll(() => noteTask.getAttribute('aria-checked')).toBe('true');
      const disclosure = card.locator('.preview-disclosure button');
      const hitSize = () => disclosure.evaluate((button) => {
        const area = getComputedStyle(button, '::before');
        return [area.width, area.height];
      });
      await expect.poll(hitSize).toEqual(['36px', '36px']);
      const beforeNote = await disclosure.boundingBox();
      await disclosure.click();
      await expect.poll(async () => (await disclosure.boundingBox())?.y ?? Infinity).toBeLessThan(beforeNote?.y ?? 0);
      expect(await preview.locator('.preview-heading').textContent()).toBe('작은 제목');
      expect(await preview.locator('.preview-bullet .preview-marker').textContent()).toBe('•');
      expect(await preview.locator('.preview-number .preview-marker').textContent()).toBe('1.');
      expect(await preview.locator('.preview-bullet').evaluate((row) => parseFloat(getComputedStyle(row).paddingInlineStart))).toBeGreaterThan(0);
      await expect.poll(() => card.locator('.task-chip').textContent()).toBe('1/1');
      expect(await gauge.getAttribute('aria-valuenow')).toBe('1');
      expect(await gauge.evaluate((element: HTMLElement) => element.offsetTop)).toBe(gaugeOffset);
      await expect.poll(() => library.locator('.project-heading .task-chip').textContent()).toBe('3/3');
      expect(app.windows().filter((page) => page.url().includes('window=note'))).toHaveLength(0);
      // 본문 영역의 포인터는 열기 버튼의 클릭 영역으로 전달된다.
      const heading = preview.locator('.preview-heading');
      const center = (item: Element) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        const point = { x: x + width / 2, y: y + height / 2 };
        const button = document.elementFromPoint(point.x, point.y)?.closest('.card-open');
        return button && item.closest('.note-card')?.contains(button) ? point : null;
      };
      await heading.scrollIntoViewIfNeeded();
      await expect.poll(() => heading.evaluate(center)).not.toBeNull();
      const point = await heading.evaluate(center);
      if (!point) throw new Error('목록 본문이 보이지 않음');
      await library.mouse.click(point.x, point.y);
      const editor = await windowWith(app, '.editor-screen');
      await expect.poll(() => editor.locator('.md-checkbox.is-checked').count()).toBe(1);
      // 목록·캔버스는 동시에 열리지 않으므로(NOTE-001) 캔버스로 바꿔 같은 진행률을 확인한다.
      await library.evaluate((id) => window.memoivy?.openWindow('canvas', id), project);
      const canvas = await windowWith(app, '.canvas-screen');
      await expect.poll(() => canvas.getByRole('progressbar', { name: '작업 메모 진행률' }).getAttribute('aria-valuenow')).toBe('1');
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // 창 아래쪽 메모의 메뉴는 목록을 움직이지 않고 창 안에 다 보여야 한다.
  test('UI-001 · 목록 메모 메뉴는 창 아래에서 위로 열려 잘리지 않고 스크롤을 바꾸지 않는다', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-note-menu-'));
    const id = (i: number) => `d0000000-0000-4000-8000-00000000000${i}`;
    const notes = Array.from({ length: 8 }, (_, i) => ({ id: id(i), text: `메모 ${i}\n본문`, color: 'yellow', modified: 100 - i }));
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([
      ...notes,
      { id: id(8), text: '묶음', color: 'blue', modified: 200, canvas: { project: true } },
      { id: id(9), text: '안쪽 메모', color: 'blue', modified: 200, canvas: { parent: id(8) } },
    ]));
    const { app, library } = await launch(dir);
    try {
      await expect.poll(() => library.locator('.note-card').count()).toBe(8);
      const list = library.locator('.library-main');
      const scroll = () => list.evaluate((item) => [item.scrollTop, item.scrollHeight]);
      const openMenu = async (name: string) => {
        const before = await scroll();
        const more = library.locator('.note-card, .project-heading').filter({ hasText: name }).locator('.note-more');
        await more.click();
        const menu = library.getByRole('menu');
        // 등장 모션이 끝난 자리를 잰다.
        await menu.evaluate((item) => Promise.all(item.getAnimations().map((motion) => motion.finished)));
        expect(await scroll()).toEqual(before);
        const [box, trigger, frame] = await Promise.all([menu, more, library.locator('.app-root')].map((item) => item.boundingBox()));
        if (!box || !trigger || !frame) throw new Error('메뉴가 보이지 않음');
        expect(box.y).toBeGreaterThanOrEqual(frame.y);
        expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
        // 화면에 실제로 그려진 항목을 누를 수 있어야 한다.
        expect(await menu.getByRole('menuitem').evaluateAll((items) => items.every((item) => {
          const { x, y, width, height } = item.getBoundingClientRect();
          return item.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }))).toBe(true);
        await library.keyboard.press('Escape');
        return box.y > trigger.y ? 'below' : 'above';
      };
      expect(await openMenu('묶음')).toBe('below');
      await list.evaluate((item) => { item.scrollTop = item.scrollHeight; });
      expect(await openMenu('메모 7')).toBe('above');
      // 프로젝트 안쪽 카드는 펼침 변형(transform)이 걸리는 자리라 따로 확인한다.
      await library.getByRole('button', { name: '묶음 펼치기' }).click();
      const inner = library.locator('.project-item').filter({ hasText: '안쪽 메모' });
      await inner.evaluate((item) => Promise.all(item.closest('.project-contents')?.getAnimations({ subtree: true }).map((motion) => motion.finished) ?? []));
      // 안쪽 카드를 창 맨 아래에 두어 위로 여는 경로를 지나게 한다.
      await inner.evaluate((item) => item.scrollIntoView({ block: 'end' }));
      await openMenu('안쪽 메모');
    } finally {
      await quit(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
