// e2e 실패 요약(OPS-003): 깨진 명세·멈춘 위치·재현 명령을 CI 첫 화면에 보인다. 입력만으로 글을 만드는 순수 함수다.
import { contractOf } from './contracts.mjs';

const cell = (text) => text.replaceAll('|', '\\|').replaceAll(/\s+/g, ' ').trim();
const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** 로컬 재현 명령. 테스트 이름은 정규식으로 해석되므로 특수 문자를 막는다. */
export function reproduceCommand({ file, title }) {
  return `mise run test:e2e -- ${file} -t "${title.replaceAll(REGEXP_SPECIAL, '\\$&')}"`;
}

/**
 * @param {{ file: string, title: string, message: string, line?: number }[]} failures
 * @param {{ contracts: Map<string, string>, attempt: number, link?: (path: string, line?: number) => string }} context
 * @returns {string} 알릴 것이 없으면 빈 문자열.
 */
export function failureSummary(failures, { contracts, attempt, link = (path) => path }) {
  const parts = [];
  if (attempt > 1) parts.push(`> ⚠ ${attempt}번째 실행이다.${failures.length ? '' : ' 앞선 실패가 재실행으로 가려졌다. 원인을 확인한다(OPS-003 근거 있는 재시도).'}`);
  if (failures.length) {
    const rows = failures.map(({ file, title, message, line }) => {
      const id = contractOf(title);
      const doc = id && contracts.get(id);
      return `| ${doc ? `[${id}](${link(doc)})` : id ?? '-'} | ${cell(title.slice(id ? id.length + 3 : 0))} | [${file}${line ? `:${line}` : ''}](${link(file, line)}) | ${cell(message.split('\n')[0])} |`;
    });
    parts.push(`### 실패한 e2e ${failures.length}개`, ['| 명세 | 테스트 | 멈춘 위치 | 오류 |', '|---|---|---|---|', ...rows].join('\n'),
      '로컬 재현', `\`\`\`bash\n${failures.map(reproduceCommand).join('\n')}\n\`\`\``);
  }
  return parts.length ? `${parts.join('\n\n')}\n` : '';
}
