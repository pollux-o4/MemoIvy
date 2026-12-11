// 명세 ID와 e2e 제목의 연결 규칙(SSoT). 제목 검사와 실패 보고가 함께 쓴다(OPS-003).
import { readdirSync } from 'node:fs';
import path from 'node:path';

const CONTRACT = /^([A-Z]+-\d{3}) · /;

/** 제목이 검증하는 명세 ID. 없으면 undefined. */
export function contractOf(title) {
  return CONTRACT.exec(title)?.[1];
}

/** 현행 명세: ID → 문서 경로. 폐기한 명세는 뺀다. */
export function currentContracts(root = 'docs/specs') {
  const found = new Map();
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const id = /^([A-Z]+-\d{3})--.*\.md$/.exec(path.basename(file))?.[1];
    if (id && !file.endsWith('--retired.md')) found.set(id, path.posix.join(root, file.replaceAll('\\', '/')));
  }
  return found;
}
