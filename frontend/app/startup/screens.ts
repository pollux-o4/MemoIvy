import { preloadable } from './preloadable';

/** 창 하나는 화면 하나다. 창은 자기 화면의 코드만 읽는다(PERF-003). */
export const SCREENS = {
  library: preloadable(() => import('../../features/library/Library').then((module) => module.Library)),
  note: preloadable(() => import('../../features/editor/Editor').then((module) => module.Editor)),
  canvas: preloadable(() => import('../../features/canvas/Canvas').then((module) => module.Canvas)),
  files: preloadable(() => import('../../features/attachments/Files').then((module) => module.Files)),
  settings: preloadable(() => import('../../features/settings/Settings').then((module) => module.Settings)),
  help: preloadable(() => import('../../features/help/Help').then((module) => module.Help)),
};
export type Screen = keyof typeof SCREENS;

const isScreen = (value: string | null): value is Screen => value !== null && Object.hasOwn(SCREENS, value);

/** 창 주소(`?window=`)가 가리키는 화면. 모르면 목록이다. */
export function screenOf(search: string): Screen {
  const requested = new URLSearchParams(search).get('window');
  return isScreen(requested) ? requested : 'library';
}
