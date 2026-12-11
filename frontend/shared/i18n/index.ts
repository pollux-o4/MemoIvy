import { en } from './en';
import { type Catalog, ko, type MessageKey, type Params } from './ko';

/**
 * 화면 언어(#35, UI-003). 설정의 언어 선택을 따르고, 시스템이면 운영체제 언어가 한국어일 때 한국어, 그 밖은 영어다.
 * 창 하나 안에서는 바뀌지 않는다: 서식·단축키 같은 모듈 수준 표는 불러올 때 한 번 번역된다. 선택이 바뀌면 창을 다시 그린다.
 */
export type Locale = 'ko' | 'en';

const CATALOGS: Record<Locale, Catalog> = { ko, en };

/** 언어 태그(예: ko-KR, en-US)에서 화면 언어를 고른다. 모르거나 없으면 영어다. */
export function resolveLocale(language: string | undefined): Locale {
  return language?.trim().toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

// Electron 화면의 navigator.language는 앱 로캘(운영체제 언어, --lang 스위치)을 따른다.
/** 설정의 언어 선택. system은 운영체제 언어를 따른다(UI-003). */
export type LanguageChoice = 'system' | Locale;
export const localeOf = (choice: LanguageChoice, language: string | undefined): Locale => (choice === 'system' ? resolveLocale(language) : choice);
/** 언어 이름은 그 언어로 쓴다. 어느 화면 언어에서든 자기 언어를 찾을 수 있게 번역하지 않는다. */
export const LANGUAGE_NAMES: Record<Locale, string> = { ko: '한국어', en: 'English' };

/**
 * 창을 띄울 때 바로 쓸 언어 선택의 사본. 엔진 설정은 비동기로 오므로, 화면을 그리기 전에는 이 창 프로필에 남긴 마지막 선택을 쓴다.
 * 엔진 설정과 다르면 useLanguage가 사본을 고치고 창을 다시 그린다.
 */
const CHOICE_CACHE_KEY = 'memoivy.language';
function cachedChoice(): LanguageChoice {
  try {
    const value = globalThis.localStorage?.getItem(CHOICE_CACHE_KEY);
    return value === 'ko' || value === 'en' ? value : 'system';
  } catch {
    return 'system';
  }
}
/** 사본을 남긴다. 남기지 못하면 false: 다시 그려도 같은 언어로 떠 반복되므로 다시 그리지 않는다. */
export function rememberChoice(choice: LanguageChoice): boolean {
  try {
    globalThis.localStorage.setItem(CHOICE_CACHE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

let current: Locale = localeOf(cachedChoice(), globalThis.navigator?.language);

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
