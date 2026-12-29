import path from 'node:path';
import { build, type Rolldown } from 'vite';
import { beforeAll, expect, test, vi } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
/** 목록 창이 처음 읽는 코드의 한도. 2026-12 실측 약 315KB에 여유를 둔 값이다. */
const LIBRARY_BUDGET_BYTES = 350_000;

let chunks: Map<string, Rolldown.OutputChunk>;
let stylesheets: string[];
beforeAll(async () => {
  // 배포본과 같은 React(개발용 검사 제외)로 잰다.
  vi.stubEnv('NODE_ENV', 'production');
  const result = await build({ configFile: path.join(root, 'vite.config.ts'), root: path.join(root, 'frontend'), logLevel: 'silent', build: { write: false } }) as Rolldown.RolldownOutput;
  stylesheets = result.output.map((item) => item.fileName).filter((name) => name.endsWith('.css'));
  vi.unstubAllEnvs();
  chunks = new Map(result.output.filter((item) => item.type === 'chunk').map((chunk) => [chunk.fileName, chunk]));
});

/** 창이 뜰 때 읽는 조각: 진입점과 그 화면, 그리고 둘이 정적으로 부르는 모든 조각. */
function loadedBy(screenModule: string) {
  const seen = new Set<Rolldown.OutputChunk>();
  const visit = (chunk: Rolldown.OutputChunk | undefined) => {
    if (!chunk || seen.has(chunk)) return;
    seen.add(chunk);
    for (const name of chunk.imports) visit(chunks.get(name));
  };
  for (const chunk of chunks.values()) if (chunk.isEntry || chunk.facadeModuleId?.endsWith(screenModule)) visit(chunk);
  return [...seen];
}

test('PERF-003 · 목록 창은 편집기·캔버스 코드를 읽지 않고 코드 한도를 지킨다', () => {
  const loaded = loadedBy('/library/Library.tsx');
  const modules = loaded.flatMap((chunk) => chunk.moduleIds);
  expect(modules.some((id) => id.endsWith('/library/Library.tsx'))).toBe(true);
  expect(modules.filter((id) => /node_modules\/@codemirror\/|\/features\/(editor|canvas)\/(Editor|Canvas)\.tsx$/.test(id))).toEqual([]);
  expect(loaded.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0)).toBeLessThan(LIBRARY_BUDGET_BYTES);
});

// 회귀 방지: 화면마다 나뉜 스타일은 읽은 순서대로 겹쳐, 펼친 프로젝트의 할 일이 다른 요소에 가렸다.
test('PERF-003 · 모든 창이 스타일을 정해진 순서 하나로 읽는다', () => {
  expect(stylesheets, '컴포넌트의 CSS를 frontend/styles.ts 목록에 넣는다').toHaveLength(1);
});
