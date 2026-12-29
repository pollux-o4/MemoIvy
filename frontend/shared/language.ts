import { useEffect } from 'react';
import { LANGUAGE_PARAM, type LanguageChoice, languageChoice, locale, localeOf } from './i18n';
import { saveAndReload } from './reload';

/** 엔진 preference 키 `language`에 저장해 모든 창이 snapshot으로 공유한다(UI-003). */
export const LANGUAGE_KEY = 'language';

export function readLanguage(preferences?: Record<string, unknown>): LanguageChoice {
  return languageChoice(preferences?.[LANGUAGE_KEY]);
}

/** 고른 언어로 여는 창 주소. 다시 불러온 창은 이 언어로 떠서 되풀이해 불러오지 않는다. */
export function addressIn(choice: LanguageChoice, address: string): string {
  const url = new URL(address);
  url.searchParams.set(LANGUAGE_PARAM, choice);
  return url.href;
}

/**
 * 창의 화면 언어를 설정에 맞춘다. 다르면 초안을 저장하고 창을 다시 그린다.
 * choice는 snapshot을 받기 전에는 undefined다. 데스크톱 창에서만 켠다: 미리보기·스토리는 언어를 고정해 쓴다.
 */
export function useLanguage(choice: LanguageChoice | undefined, active: boolean) {
  useEffect(() => {
    if (!active || choice === undefined || localeOf(choice, navigator.language) === locale()) return;
    void saveAndReload(() => window.location.replace(addressIn(choice, window.location.href))).catch(() => undefined);
  }, [active, choice]);
}
