// 로컬 관문 통과 기록(SSoT): 같은 코드(트리)를 두 번 검사하지 않는다(OPS-003).
// 한 줄이 "<단계> <트리 해시>"다. 넓은 단계의 통과는 좁은 단계의 통과를 포함한다.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** 좁은 단계부터 넓은 단계 순서. */
export const LEVELS = ['push', 'full'];
const KEEP = 50;

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

/** 이 트리가 level 이상을 통과했는가. */
export function hasPassed(file, level, tree) {
  const enough = LEVELS.slice(LEVELS.indexOf(level)).map((name) => `${name} ${tree}`);
  return read(file).some((line) => enough.includes(line));
}

/** 통과를 남긴다. 최근 KEEP개만 두어 크기를 묶고, 이름 바꾸기로 한 번에 바꿔 중단돼도 깨지지 않는다. */
export function recordPass(file, level, tree) {
  const line = `${level} ${tree}`;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${[...read(file).filter((old) => old !== line), line].slice(-KEEP).join('\n')}\n`);
  renameSync(`${file}.tmp`, file);
}
