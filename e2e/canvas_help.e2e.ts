import { describe, expect, test } from 'vitest';
import { launch, quit, windowWith } from './support/app';

describe('캔버스 도움말', () => {
  test('KEY-001 · 캔버스 사용법: 주제 전환·검색·시연 재생과 포커스 복귀', async () => {
    // 시연이 재생되는지 보므로 전체 모션으로 띄운다.
    const { app, library } = await launch(undefined, { motion: 'full' });
    try {
      await library.getByRole('button', { name: '캔버스 열기' }).first().click();
      const canvas = await windowWith(app, '.canvas-screen');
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
    } finally { await quit(app); }
  });
});
