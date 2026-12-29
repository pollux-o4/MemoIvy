// Storybook 정적 빌드를 준비한다. 입력이 그대로면 바로 끝난다.
import { serveStorybook } from './lib/storybook-static.mjs';

(await serveStorybook()).close();
