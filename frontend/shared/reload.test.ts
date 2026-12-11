import { expect, test, vi } from 'vitest';
import { readLanguage } from './language';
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

test('the language preference reads known choices and falls back to system', () => {
  expect(readLanguage({ language: 'en' })).toBe('en');
  expect(readLanguage({ language: 'ko' })).toBe('ko');
  expect(readLanguage({ language: 'ja' })).toBe('system');
  expect(readLanguage(undefined)).toBe('system');
});
