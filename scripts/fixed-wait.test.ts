import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// 적합성 함수: 관문은 검사를 동시에 돌려 CPU가 바쁘다. 정한 시간만 기다리는 테스트는 그때 거짓 실패한다(OPS-003).
test('OPS-003 · 데스크톱 단위 테스트는 고정 시간을 기다리지 않는다', () => {
  const waits = readdirSync('desktop').filter((file) => file.endsWith('.test.cjs'))
    .filter((file) => /setTimeout\(\s*(resolve|r|done)\b/.test(readFileSync(`desktop/${file}`, 'utf8')));
  expect(waits).toEqual([]);
});
