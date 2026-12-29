// Storybook 상호작용·접근성 검사: 새 정적 빌드에 test-storybook을 돌린다.
// 사용: node scripts/test-stories.mjs [--build | --no-build] [test-storybook 인자...]
// 기본은 입력이 바뀌었을 때만 다시 빌드한다(--build: 항상, --no-build: 있는 빌드 그대로).
import { bin, run, serveStorybook } from './lib/storybook-static.mjs';
import { WORKERS } from './lib/worker-budget.mjs';

const args = process.argv.slice(2);
const build = args.includes('--build') ? true : args.includes('--no-build') ? false : 'auto';
const storybook = await serveStorybook({ build });
const code = await run(bin('test-storybook'), ['--url', storybook.url, '--maxWorkers', String(WORKERS.stories), ...args.filter((arg) => arg !== '--build' && arg !== '--no-build')]);
storybook.close();
process.exit(code);
