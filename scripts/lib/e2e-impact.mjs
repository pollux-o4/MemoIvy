// 변경 영향 계산(SSoT): 바뀐 파일에서 돌릴 e2e 파일을 정한다. CI(e2e-plan)와 로컬(mise run test:affected)이 함께 쓴다(OPS-003).
// 규칙에 없는 파일은 영향 범위를 모르므로 전체를 돌린다. 파일·규칙 수에 비례한다(O(파일×규칙)).

import { existsSync } from 'node:fs';

/** @typedef {{ scope: 'none' | 'some' | 'all', suites: string[], reason: string }} Impact */

const NOTHING = [];
const suite = (name) => `e2e/${name}.e2e.ts`;

/** 위에서부터 처음 맞는 규칙 하나를 쓴다. 새 영역은 여기에 한 줄 더한다. */
const RULES = [
  // 앱 실행에 들어가지 않는 파일. 정적 점검·단위 테스트(verify)가 맡는다.
  [/^(docs|prototypes|rooms|distribution|snap|integration|frontend\/design|\.ltm|\.githooks|\.storybook|\.claude)\//, NOTHING],
  [/\.(test|stories)\.[cm]?[jt]sx?$/, NOTHING],
  [/(^|\/)(LICENSE|[^/]+\.md)$/, NOTHING],
  [/^(biome|knip|\.jscpd)\.json$|^\.dependency-cruiser\.cjs$/, NOTHING],
  [/^\.github\/(?!workflows\/ci\.yml$|actions\/setup\/)/, NOTHING],
  // e2e가 쓰는 실행 도구와 이 규칙 자체는 빼서 전체 실행으로 보낸다.
  [/^scripts\/(?!budget\.mjs$|e2e-plan\.mjs$|lib\/(time-budget|e2e-impact)\.mjs$)/, NOTHING],
  // 화면 기능 → 그 기능을 조작하는 e2e.
  [/^frontend\/features\/canvas\//, ['canvas_camera', 'canvas_cards'].map(suite)],
  [/^frontend\/features\/editor\//, ['editing', 'desktop', 'canvas_cards'].map(suite)],
  [/^frontend\/features\/(library|attachments)\//, ['editing', 'desktop'].map(suite)],
  [/^frontend\/features\/(settings|help)\//, ['desktop'].map(suite)],
];
const E2E_SUITE = /^e2e\/[\w-]+\.e2e\.ts$/;

/** 규칙이 가리키는 e2e 파일. 이름이 바뀌어 빈 실행이 되지 않도록 테스트가 실제 파일과 맞춘다. */
export const referencedSuites = () => new Set(RULES.flatMap(([, suites]) => suites));

/** @returns {Impact} */
export const everything = (reason) => ({ scope: 'all', suites: [], reason });

/** @param {string[]} files @param {(file: string) => boolean} exists 지운 e2e 파일은 돌릴 수 없어 전체로 보낸다. @returns {Impact} */
export function impactOf(files, exists = existsSync) {
  const selected = new Set();
  for (const file of files) {
    if (E2E_SUITE.test(file) && exists(file)) { selected.add(file); continue; }
    const rule = RULES.find(([pattern]) => pattern.test(file));
    if (!rule) return everything(`영향 범위를 모르는 변경: ${file}`);
    for (const name of rule[1]) selected.add(name);
  }
  const suites = [...selected].sort();
  return suites.length
    ? { scope: 'some', suites, reason: `파일 ${files.length}개 변경` }
    : { scope: 'none', suites, reason: '앱 실행에 영향 없는 변경' };
}

/**
 * CI 실행 하나의 범위. dev 푸시와 PR만 변경분으로 좁힌다. 출시 PR이 열려 있거나 기준 커밋을 모르면 전체를 돌린다.
 * @param {{ event: string, ref: string, releasePending: boolean, files: string[] | null }} run
 * @returns {Impact}
 */
export function planRun({ event, ref, releasePending, files }) {
  const devPush = event === 'push' && ref === 'refs/heads/dev';
  if (!devPush && event !== 'pull_request') return everything('수동 실행 또는 출시');
  if (devPush && releasePending) return everything('출시 PR이 열려 있음');
  return files ? impactOf(files) : everything('비교할 통과 커밋을 찾지 못함');
}
