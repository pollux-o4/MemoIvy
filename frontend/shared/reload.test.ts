import { expect, test, vi } from 'vitest';
import { addressIn, readLanguage } from './language';
import { beforeReload, saveAndReload } from './reload';

test('UI-003 · drafts are saved before the window reloads, and a failed save keeps the window', async () => {
  const order: string[] = [];
  const stop = beforeReload(async () => { order.push('saved'); });
  await saveAndReload(() => order.push('reloaded'));
  expect(order).toEqual(['saved', 'reloaded']);
  stop();

  const reload = vi.fn();
  const stopFailing = beforeReload(async () => { throw new Error('save failed'); });
  await expect(saveAndReload(reload)).rejects.toThrow('save failed');
  expect(reload).not.toHaveBeenCalled();
  stopFailing();
});

test('UI-003 · a window reloaded for a new language keeps its screen and opens in that language', () => {
  const address = new URL(addressIn('en', 'file:///app/index.html?window=note&id=1&language=ko'));
  expect(Object.fromEntries(address.searchParams)).toEqual({ window: 'note', id: '1', language: 'en' });
});

test('the language preference reads known choices and falls back to system', () => {
  expect(readLanguage({ language: 'en' })).toBe('en');
  expect(readLanguage({ language: 'ko' })).toBe('ko');
  expect(readLanguage({ language: 'ja' })).toBe('system');
  expect(readLanguage(undefined)).toBe('system');
});
