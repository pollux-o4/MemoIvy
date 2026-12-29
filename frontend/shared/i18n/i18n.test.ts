import { expect, test } from 'vitest';
import { en } from './en';
import { locale, localeOf, resolveLocale, translate } from './index';
import { ko } from './ko';

test('a Korean OS language shows Korean and every other language shows English', () => {
  for (const language of ['ko', 'ko-KR', 'KO-kr', ' ko ']) expect(resolveLocale(language)).toBe('ko');
  for (const language of ['en-US', 'ja-JP', 'de', '', undefined]) expect(resolveLocale(language)).toBe('en');
});

test('a chosen language wins over the OS language, and system follows the OS', () => {
  expect(localeOf('en', 'ko-KR')).toBe('en');
  expect(localeOf('ko', 'en-US')).toBe('ko');
  expect(localeOf('system', 'ko-KR')).toBe('ko');
  expect(localeOf('system', 'en-US')).toBe('en');
});

test('unit tests run with the Korean screen language', () => {
  expect(locale()).toBe('ko');
});

test('the English catalog has exactly the keys of the Korean one, with no empty text', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(ko).sort());
  for (const [key, message] of Object.entries(en)) {
    if (typeof message === 'string') expect(message.trim(), key).not.toBe('');
  }
});

test('placeholders are filled and English counts use singular or plural', () => {
  expect(translate('ko', 'count.notes', { count: 3 })).toBe('메모 3개');
  expect(translate('en', 'count.notes', { count: 1 })).toBe('1 note');
  expect(translate('en', 'count.notes', { count: 3 })).toBe('3 notes');
  expect(translate('en', 'disclosure.expand', { label: 'Links' })).toBe('Expand Links');
  expect(translate('ko', 'disclosure.expand', {})).toBe('{label} 펼치기');
});

test('English text keeps the same placeholders as the Korean text', () => {
  const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [key, message] of Object.entries(ko)) {
    const english = en[key as keyof typeof ko];
    if (typeof message === 'string' && typeof english === 'string') expect(names(english), key).toEqual(names(message));
  }
});
