// 변경 영향 계산(SSoT): 바뀐 파일에서 돌릴 e2e 파일을 정한다. CI(e2e-plan)와 로컬(mise run test:affected)이 함께 쓴다(OPS-003).
// 규칙에 없는 파일은 영향 범위를 모르므로 전체를 돌린다. 파일·규칙 수에 비례한다(O(파일×규칙)).

import { readdirSync } from 'node:fs';
import path from 'node:path';

/** @typedef {{ scope: 'none' | 'some' | 'all', suites: string[], reason: string }} Impact */

const NOTHING = [];
/** 지금 있는 e2e 파일. 파일을 나누거나 더해도 이름 앞부분(영역)으로 찾아 규칙을 고치지 않는다. */
const currentSuites = () => readdirSync('e2e').filter((name) => name.endsWith('.e2e.ts')).map((name) => `e2e/${name}`);

/** 위에서부터 처음 맞는 규칙 하나를 쓴다. 새 영역은 여기에 한 줄 더한다. */
const RULES = [
  // 앱 실행에 들어가지 않는 파일. 정적 점검·단위 테스트(verify)가 맡는다.
  [/^(docs|prototypes|rooms|distribution|snap|integration|frontend\/design|\.ltm|\.githooks|\.storybook|\.claude)\//, NOTHING],
  [/\.(test|stories)\.[cm]?[jt]sx?$/, NOTHING],
  [/(^|\/)(LICENSE|[^/]+\.md)$/, NOTHING],
  [/^(biome|knip|\.jscpd)\.json$|^\.dependency-cruiser\.cjs$/, NOTHING],
  [/^\.github\/(?!workflows\/ci\.yml$|actions\/setup\/)/, NOTHING],
  // e2e가 쓰는 실행 도구와 이 규칙 자체는 빼서 전체 실행으로 보낸다.
  [/^scripts\/(?!budget\.mjs$|e2e-plan\.mjs$|install-e2e\.mjs$|lib\/(time-budget|e2e-impact)\.mjs$)/, NOTHING],
  // 화면 기능 → 그 기능을 조작하는 e2e 영역(e2e/<영역>_*.e2e.ts).
  [/^frontend\/features\/canvas\//, ['canvas']],
  [/^frontend\/features\/editor\//, ['editing', 'desktop', 'canvas']],
  [/^frontend\/features\/(library|attachments)\//, ['editing', 'desktop']],
  [/^frontend\/features\/(settings|help)\//, ['desktop']],
];
const E2E_SUITE = /^e2e\/[\w-]+\.e2e\.ts$/;

/** 규칙이 가리키는 e2e 영역. 이름이 바뀌어 빈 실행이 되지 않도록 테스트가 실제 파일과 맞춘다. */
export const referencedAreas = () => new Set(RULES.flatMap(([, areas]) => areas));
export const suitesIn = (area, suites = currentSuites()) => suites.filter((file) => file.startsWith(`e2e/${area}_`));

/** @returns {Impact} */
export const everything = (reason) => ({ scope: 'all', suites: [], reason });

/** @param {string[]} files @param {string[]} existing 지금 있는 e2e 파일. 지운 파일은 돌릴 수 없어 전체로 보낸다. @returns {Impact} */
export function impactOf(files, existing = currentSuites()) {
  const selected = new Set();
  for (const file of files) {
    if (E2E_SUITE.test(file) && existing.includes(file)) { selected.add(file); continue; }
    const rule = RULES.find(([pattern]) => pattern.test(file));
    if (!rule) return everything(`영향 범위를 모르는 변경: ${file}`);
    for (const area of rule[1]) for (const name of suitesIn(area, existing)) selected.add(name);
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

/** 2026-12 실측: 한 대는 약 70초로 Windows의 가장 긴 파일보다 길다. */
const LINUX_MACHINES = 2;

/**
 * 클라우드 e2e 작업 목록. 전체 시간은 가장 긴 작업이 정한다.
 * Windows는 앱들이 화면 포커스 하나를 다퉈 한 기계에서 함께 돌릴 수 없으므로 파일마다 기계를 따로 쓴다.
 * Linux는 파일마다 가상 화면을 따로 띄워 한 기계에서 함께 돌리므로(lib/worker-budget.mjs) 기계 LINUX_MACHINES대에 번갈아 나눈다.
 * @param {Impact & { linux: boolean }} plan @param {string[]} existing
 * @returns {{ os: string, name: string, suites: string }[]}
 */
export function cloudJobs({ scope, suites, linux }, existing = currentSuites()) {
  if (scope === 'none') return [];
  const files = scope === 'all' ? existing : suites;
  const windows = files.map((file) => ({ os: 'windows-2025', name: path.basename(file, '.e2e.ts'), suites: file }));
  if (!linux) return windows;
  const groups = Array.from({ length: LINUX_MACHINES }, (_, machine) => files.filter((_file, i) => i % LINUX_MACHINES === machine)).filter((group) => group.length);
  return [...windows, ...groups.map((group, i) => ({ os: 'ubuntu-24.04', name: `묶음 ${i + 1}`, suites: group.join(' ') }))];
}

/**
 * 클라우드에서 Linux 검사까지 돌릴지. 소유자의 dev 푸시와 PR은 로컬 관문이 이미 맡는다.
 * 봇·외부 기여자·출시 재검사처럼 로컬 관문을 거치지 않은 실행과, 모르는 실행은 모두 돌린다.
 * @param {{ event: string, ref: string, author?: string, owner: string, localLinux?: boolean }} run localLinux: 수동 실행이 로컬 결과를 쓰겠다고 밝힘
 */
export function needsCloudLinux({ event, ref, author, owner, localLinux = false }) {
  if (event === 'pull_request') return author !== owner;
  if (event === 'push') return ref !== 'refs/heads/dev';
  return !localLinux;
}
