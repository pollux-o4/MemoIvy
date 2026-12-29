import type { Page } from 'playwright';

/** 보드 안에 온전히 들어온 카드 수. */
export const cardsInside = (canvas: Page) => canvas.locator('.canvas-board').evaluate((board) => {
  const area = board.getBoundingClientRect();
  return [...board.querySelectorAll('.canvas-note')].map((card) => card.getBoundingClientRect())
    .filter((card) => card.left >= area.left && card.top >= area.top && card.right <= area.right && card.bottom <= area.bottom).length;
});
