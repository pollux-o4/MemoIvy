import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line } from '@codemirror/state';

/** 줄 앞 들여쓰기와 인용 표식(`>`, 겹쳐도 됨). 서식 명령은 이 부분을 늘 그대로 둔다. */
const LEAD = /^(?:[ \t]*>)*[ \t]*/;
/** 들여쓰기·인용 뒤에 오는 블록 표식 하나(제목·체크·목록·번호). */
const MARKER = /^(?:#{1,6}[ \t]+|[-*+][ \t]+\[[ xX/]][ \t]+|[-*+][ \t]+|\d+[.)][ \t]+)/;
const CODE_BLOCKS = new Set(['FencedCode', 'CodeBlock']);

export type LineParts = Readonly<{ lead: string; marker: string; body: string }>;

/**
 * 줄을 `들여쓰기·인용 | 블록 표식 | 본문`으로 나눈다. 글자 서식은 본문에, 줄 서식은 블록 표식 자리에 건다.
 * 줄 문법 해석의 단일 기준이다.
 */
export function lineParts(text: string): LineParts {
  const lead = LEAD.exec(text)?.[0] ?? '';
  const marker = MARKER.exec(text.slice(lead.length))?.[0] ?? '';
  return { lead, marker, body: text.slice(lead.length + marker.length) };
}

export type SyntaxNode = ReturnType<typeof syntaxTree>['topNode'];

/** 이 자리에서 뿌리까지 문법 노드를 안쪽부터 차례로 낸다. 서식·코드 판정이 공유하는 O(깊이) 탐색. */
export function* ancestors(state: EditorState, pos: number, side: -1 | 0 | 1 = 1): Generator<SyntaxNode> {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side); node; node = node.parent) yield node;
}

/** 이 자리가 코드 블록(울타리·들여쓰기 코드) 안인지. 코드 안의 서식 기호는 글자 그대로 남아 코드를 바꾼다. */
export function inCodeBlock(state: EditorState, pos: number): boolean {
  for (const node of ancestors(state, pos)) if (CODE_BLOCKS.has(node.name)) return true;
  return false;
}

/** 같은 상태에서 여러 번 묻는 계산을 한 번만 한다. EditorState는 불변이라 상태를 열쇠로 써도 안전하다. */
export function perState<T>(compute: (state: EditorState) => T): (state: EditorState) => T {
  const cache = new WeakMap<EditorState, T>();
  return (state) => {
    if (!cache.has(state)) cache.set(state, compute(state));
    return cache.get(state) as T;
  };
}

/**
 * 선택이 걸친 줄들. 끌어서 다음 줄 맨 앞에서 멈춘 선택은 그 줄을 빼서 사용자가 본 범위와 맞춘다.
 * 서식 명령이 줄 단위로 일반화되는 공통 기반이며 비용은 O(줄 수)다.
 */
export function selectedLines(state: EditorState): Line[] {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  let last = state.doc.lineAt(to).number;
  if (last > first && state.doc.line(last).from === to) last -= 1;
  return Array.from({ length: last - first + 1 }, (_, index) => state.doc.line(first + index));
}
