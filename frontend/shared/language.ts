import { useEffect } from 'react';
import { type LanguageChoice, locale, localeOf, rememberChoice } from './i18n';
import { saveAndReload } from './reload';

/** 엔진 preference 키 `language`에 저장해 모든 창이 snapshot으로 공유한다(UI-003). */
export const LANGUAGE_KEY = 'language';

export function readLanguage(preferences?: Record<string, unknown>): LanguageChoice {
  const raw = preferences?.[LANGUAGE_KEY];
  return raw === 'ko' || raw === 'en' ? raw : 'system';
}

/**
 * 창의 화면 언어를 설정에 맞춘다. 다르면 초안을 저장하고 창을 다시 그린다.
 * choice는 snapshot을 받기 전에는 undefined다. 데스크톱 창에서만 켠다: 미리보기·스토리는 언어를 고정해 쓴다.
 */
export function useLanguage(choice: LanguageChoice | undefined, active: boolean) {
  useEffect(() => {
    if (!active || choice === undefined || !rememberChoice(choice)) return;
    if (localeOf(choice, navigator.language) !== locale()) void saveAndReload().catch(() => undefined);
  }, [active, choice]);
}
