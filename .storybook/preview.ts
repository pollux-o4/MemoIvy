import '../frontend/styles';
import type { Preview } from '@storybook/react-vite';
import { setLocale } from '../frontend/shared/i18n';
import { SCREENS } from '../frontend/app/startup/screens';

// 스토리와 상호작용 검사는 한국어 문구를 기준으로 쓴다. 브라우저 언어와 상관없이 한국어로 그린다(#35).
setLocale('ko');

const preview: Preview = {
  // 앞 스토리가 남긴 화면 기억(캔버스 위치 등)이 다음 스토리로 새지 않게 한다.
  beforeEach: () => { localStorage.clear(); },
  // 앱은 창을 그리기 전에 화면 코드를 받는다. 스토리도 같은 상태에서 시작한다.
  loaders: [async () => { await Promise.all(Object.values(SCREENS).map((screen) => screen.preload())); }],
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    backgrounds: { disable: true },
    // Storybook이 정적으로 읽으므로 인라인으로 둔다. 최상위 순서는 frontend/design/hierarchy.ts의 SECTIONS와 같아야 한다(hierarchy.test).
    options: {
      storySort: {
        order: [
          'Onboarding',
          ['Start Here', 'Foundations', ['Tokens']],
          'Screens',
          'Interactions',
        ],
      },
    },
  },
};

export default preview;
