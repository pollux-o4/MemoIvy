import { en } from './en';
import { type Catalog, ko, type MessageKey, type Params } from './ko';

/**
 * 화면 언어(#35). 운영체제 언어가 한국어면 한국어, 그 밖은 영어다.
 * 실행 중에는 바뀌지 않는다: 서식·단축키 같은 모듈 수준 표는 불러올 때 한 번 번역된다.
 */
export type Locale = 'ko' | 'en';

const CATALOGS: Record<Locale, Catalog> = { ko, en };

/** 언어 태그(예: ko-KR, en-US)에서 화면 언어를 고른다. 모르거나 없으면 영어다. */
export function resolveLocale(language: string | undefined): Locale {
  return language?.trim().toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

// Electron 화면의 navigator.language는 앱 로캘(운영체제 언어, --lang 스위치)을 따른다.
let current: Locale = resolveLocale(globalThis.navigator?.language);

export const locale = (): Locale => current;

/** 언어를 고정한다. 시험·Storybook처럼 문구를 단정하는 곳에서 번역된 모듈을 불러오기 전에 부른다. */
export function setLocale(next: Locale) { current = next; }

export function translate(target: Locale, key: MessageKey, params: Params = {}): string {
  const message = CATALOGS[target][key];
  if (typeof message === 'function') return message(params);
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/** 현재 화면 언어의 문구. `{name}` 자리는 params로 채운다. */
export const t = (key: MessageKey, params?: Params): string => translate(current, key, params);

export type { MessageKey };
