import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { FormatCommand } from './format_command';
import { inCodeBlock, lineParts, perState, selectedLines } from './syntax_query';

/** 줄 서식 하나의 정의. `prefix`는 같은 깊이에서 몇 번째 줄인지 받아 표식을 만든다(번호 목록은 1. 2. 3.). */
export type LineFormat = Readonly<{ prefix: (index: number) => string; match: RegExp }>;

/** 서식을 걸 줄: 선택이 걸친 줄 중 코드 블록이 아닌 줄. 여러 줄이면 빈 줄은 건너뛴다(빈 체크 항목이 생기지 않게). */
const formatLines = perState((state: EditorState) => {
  const lines = selectedLines(state).filter((line) => !inCodeBlock(state, line.from));
  return lines.length === 1 ? lines : lines.filter((line) => line.text.trim());
});

/** 표식 판정은 들여쓰기·인용 뒤에서 한다. 그래서 하위 목록과 인용 안 목록도 같은 서식으로 본다. */
const hasFormat = (text: string, { match }: LineFormat) => match.test(text.slice(lineParts(text).lead.length));

const isActive = (format: LineFormat) => (state: EditorState) => {
  const lines = formatLines(state);
  return lines.length > 0 && lines.every((line) => hasFormat(line.text, format));
};

/**
 * 줄 서식: 고른 줄이 모두 이 서식이면 표식을 떼고, 아니면 모든 줄을 이 서식으로 맞춘다(다른 블록 표식은 바꿔 단다).
 * 들여쓰기·인용은 그대로 두고, 번호는 같은 깊이끼리 차례로 매긴다(얕은 줄이 나오면 더 깊은 번호는 새로 시작).
 * 모든 줄 변경을 한 번에 보내 실행 취소 한 번으로 되돌린다. 비용은 O(줄 수).
 */
const run = (format: LineFormat) => (view: EditorView) => {
  if (view.composing) return false;
  const { state } = view;
  const lines = formatLines(state);
  if (!lines.length) return false;
  const off = isActive(format)(state);
  const counters = new Map<string, number>();
  const changes = state.changes(lines.map((line) => {
    const { lead, marker } = lineParts(line.text);
    const from = line.from + lead.length;
    if (off) return { from, to: from + marker.length };
    for (const key of counters.keys()) if (key.length > lead.length) counters.delete(key);
    const index = counters.get(lead) ?? 0;
    counters.set(lead, index + 1);
    return { from, to: from + marker.length, insert: format.prefix(index) };
  }));
  // 커서만 있으면 새 표식 뒤로 옮겨 바로 이어 쓰게 한다(빈 줄에서 체크 목록을 누르고 End를 또 누를 필요 없음).
  const { empty, head } = state.selection.main;
  view.dispatch({ changes, ...(empty ? { selection: { anchor: changes.mapPos(head, 1) } } : {}) });
  view.focus();
  return true;
};

export const lineCommand = (format: LineFormat): FormatCommand => ({ run: run(format), isActive: isActive(format) });
