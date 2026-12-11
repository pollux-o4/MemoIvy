// e2e 계약 ID: 테스트 제목은 검증하는 명세 ID로 시작한다(OPS-003). 명세에서 테스트로 내려가고, 실패하면 깨진 계약을 바로 안다.
const TITLE = /^\s*(?:test|it)(?:\.\w+\(.*?\))?\(\s*(['"`])(.+?)\1/gm;
const CONTRACT = /^([A-Z]+-\d{3}) · /;

/** 명세 ID가 없거나 현행 명세에 없는 ID를 쓴 테스트 목록. */
export function unlinkedTests(source, contracts) {
  return [...source.matchAll(TITLE)].map((match) => match[2]).flatMap((title) => {
    const id = CONTRACT.exec(title)?.[1];
    if (!id) return [`${title}: 제목을 명세 ID로 시작한다(예: SAVE-001 · …)`];
    return contracts.has(id) ? [] : [`${title}: ${id} 명세가 없다`];
  });
}
