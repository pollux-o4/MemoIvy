import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../frontend/**/*.stories.@(ts|tsx)'],
  // 강조 표시는 화면이 바뀔 때마다 모든 요소의 스타일을 읽어, 카드 끌기 프레임에 앱의 것이 아닌 시간을 3ms 넘게 더한다(test:perf).
  features: { highlight: false },
  framework: { name: '@storybook/react-vite', options: {} },
};

export default config;
