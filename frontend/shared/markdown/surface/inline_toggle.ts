import { syntaxTree } from '@codemirror/language';
import type { ChangeSet, ChangeSpec, EditorState, SelectionRange } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { FormatCommand } from './format_command';
import { ancestors, inCodeBlock, lineParts, perState, selectedLines, type SyntaxNode } from './syntax_query';
import { t } from '../../i18n';

const PLACEHOLDER = t('format.placeholder');

type Span = Readonly<{ from: number; to: number }>;
type Enclosing = Readonly<{ open: Span; close: Span }>;

/** 감싼 결과 글자와, 감싼 뒤 고를 범위(결과 글자 안 상대 위치). */
export type Wrapped = Readonly<{ text: string; select: readonly [number, number] }>;

/**
 * 글자 서식 하나의 정의. Markdown 문법 노드가 있는 서식(`node`)은 문법 트리로 범위를 찾는다.
 * 문법 트리에 없는 서식(`<u>` 밑줄)만 범위 앞뒤 문자를 비교한다.
 * `wrap`은 감싸는 방법(전략)이다. 없으면 `left 글자 right`로 감싸고 글자를 고른다.
 * 링크처럼 감싼 뒤 사용자가 채울 자리가 따로 있으면 그 자리를 고르게 해 다음 입력을 바로 받는다.
 */
export type InlineMark = Readonly<{
  left: string;
  right?: string;
  node?: 'Emphasis' | 'StrongEmphasis' | 'Strikethrough' | 'Link';
  wrap?: (text: string) => Wrapped;
}>;

const wrapWith = (mark: InlineMark, text: string): Wrapped => {
  if (mark.wrap) return mark.wrap(text);
  const { left, right = left } = mark;
  return { text: `${left}${text}${right}`, select: [left.length, left.length + text.length] };
};

/**
 * 서식 노드의 여는·닫는 기호. 링크는 `[`가 여는 기호, `](주소)` 전체가 닫는 기호다(풀면 이름만 남는다).
 * 주소가 없는 `[글자]`는 링크로 보지 않는다.
 */
function marksOf(state: EditorState, node: SyntaxNode): Enclosing | null {
  const open = node.firstChild;
  const close = node.lastChild;
  if (!open || !close || open.from === close.from) return null;
  if (node.name !== 'Link') return { open, close };
  if (!node.getChild('URL')) return null;
  for (let child = open.nextSibling; child; child = child.nextSibling) {
    if (child.name === 'LinkMark' && state.sliceDoc(child.from, child.to) === ']') return { open, close: { from: child.from, to: node.to } };
  }
  return null;
}

/**
 * 범위를 감싼 서식의 여는·닫는 기호 위치. 없으면 null.
 * `***글자***`처럼 기호가 겹쳐도 파서가 기울임·굵게를 따로 나누므로, 고른 서식의 기호만 정확히 집는다.
 * 비용은 범위 시작에서 뿌리까지 조상 노드를 한 번 오르는 O(깊이)다.
 */
function enclosing(state: EditorState, mark: InlineMark, { from, to }: Span): Enclosing | null {
  if (mark.node) {
    for (const node of ancestors(state, from)) {
      // 범위가 그 서식 노드 안에 있으면(내용만, 기호 일부까지, 기호까지 통째로) 그 서식으로 본다.
      // 범위가 노드 밖으로 나가면(`**가** 나`) 서식이 일부에만 걸린 것이므로 켜진 것으로 보지 않는다.
      if (node.name === mark.node && from >= node.from && to <= node.to) {
        const marks = marksOf(state, node);
        if (marks) return marks;
      }
    }
    return null;
  }
  const { left, right = left } = mark;
  const selected = state.sliceDoc(from, to);
  if (selected.length >= left.length + right.length && selected.startsWith(left) && selected.endsWith(right)) {
    return { open: { from, to: from + left.length }, close: { from: to - right.length, to } };
  }
  if (state.sliceDoc(from - left.length, from) === left && state.sliceDoc(to, to + right.length) === right) {
    return { open: { from: from - left.length, to: from }, close: { from: to, to: to + right.length } };
  }
  return null;
}

/**
 * 범위에 걸치는 같은 서식 노드들. 감쌀 때 이 노드들의 기호를 떼고 범위를 노드 끝까지 넓혀 하나로 합친다.
 * 그래서 `**가** 나`를 통째로 굵게 하면 `****가** 나**` 대신 `**가 나**`가 된다.
 */
function sameMarksWithin(state: EditorState, mark: InlineMark, span: Span): { span: Span; marks: Enclosing[] } {
  if (!mark.node) return { span, marks: [] };
  let { from, to } = span;
  const marks: Enclosing[] = [];
  syntaxTree(state).iterate({ from: span.from, to: span.to, enter: (node) => {
    if (node.name !== mark.node || node.to <= span.from || node.from >= span.to) return undefined;
    const found = marksOf(state, node.node);
    if (!found) return undefined;
    marks.push(found);
    from = Math.min(from, node.from);
    to = Math.max(to, node.to);
    return false;
  } });
  return { span: { from, to }, marks };
}

/** 범위를 감싼 결과: 안쪽 같은 서식 기호를 뗀 글자를 전략대로 감싼다. */
function wrapSpan(state: EditorState, mark: InlineMark, span: Span): { change: ChangeSpec; from: number; wrapped: Wrapped } {
  const merged = sameMarksWithin(state, mark, span);
  const drop = merged.marks.flatMap(({ open, close }) => [open, close]).sort((a, b) => a.from - b.from);
  let text = '';
  let cursor = merged.span.from;
  for (const part of drop) { text += state.sliceDoc(cursor, part.from); cursor = part.to; }
  text += state.sliceDoc(cursor, merged.span.to);
  const wrapped = wrapWith(mark, text);
  return { change: { from: merged.span.from, to: merged.span.to, insert: wrapped.text }, from: merged.span.from, wrapped };
}

/** 범위 끝이 인라인 코드 안쪽(양끝 기호 사이)인지. 코드를 통째로 감싸는 것은 괜찮지만 안쪽에 기호를 넣으면 코드가 바뀐다. */
function insideInlineCode(state: EditorState, pos: number): boolean {
  for (const node of ancestors(state, pos, 0)) if (node.name === 'InlineCode' && node.from < pos && pos < node.to) return true;
  return false;
}

/**
 * 서식을 걸 범위들. 한 줄 선택은 선택 그대로(빈 선택이면 커서 자리), 여러 줄 선택은 줄마다 들여쓰기·인용·블록 표식 뒤 글자만 고른다.
 * Markdown 강조는 문단·목록 항목을 넘지 못하므로 줄을 넘는 기호 한 쌍 대신 줄마다 한 쌍을 건다.
 * 코드 블록 줄과 인라인 코드 안쪽에서 끝나는 범위는 뺀다.
 */
const targets = perState((state: EditorState): Span[] => {
  const { from, to } = state.selection.main;
  const lines = selectedLines(state);
  const spans = lines.length === 1 ? [singleSpan(state)] : lines.flatMap((line) => {
    const { lead, marker } = lineParts(line.text);
    const start = Math.max(from, line.from + lead.length + marker.length);
    const span = trimmed(state, { from: start, to: Math.min(to, line.to) });
    return span.from < span.to ? [span] : [];
  });
  return spans.filter((span) => !inCodeBlock(state, span.from) && !insideInlineCode(state, span.from) && !insideInlineCode(state, span.to));
});

/** 범위 양끝 공백을 뺀다. `**가 **`처럼 공백에 붙은 기호는 Markdown이 서식으로 읽지 않는다. */
function trimmed(state: EditorState, { from, to }: Span): Span {
  const text = state.sliceDoc(from, to);
  const start = text.length - text.trimStart().length;
  const end = text.trimEnd().length;
  return start < end ? { from: from + start, to: from + end } : { from, to: from };
}

/**
 * 한 줄 선택의 범위. 고른 글자가 없으면 커서가 놓인 단어 전체(문서 편집기의 일반 동작), 단어도 없으면 커서 자리.
 * 이렇게 하면 단어를 다시 고르는 추가 조작 없이 바로 서식을 걸거나 뗄 수 있다.
 */
function singleSpan(state: EditorState): Span {
  const { from, to, empty, head } = state.selection.main;
  if (!empty) {
    const span = trimmed(state, { from, to });
    if (span.from < span.to) return span;
  }
  const word = state.wordAt(head);
  return word ? { from: word.from, to: word.to } : { from: head, to: head };
}

/** 지금 선택에 글자 서식을 걸 수 있는지(코드뿐이면 못 건다). 선택 도구 모음을 띄울지 정한다. */
export const canFormatSelection = (state: EditorState) => targets(state).length > 0;

/** 선택(여러 줄이면 모든 줄)에 이 서식이 켜져 있는지. 도구 모음의 눌림 표시와 토글 방향이 같은 판정을 쓴다. */
function isMarkActive(state: EditorState, mark: InlineMark): boolean {
  const spans = targets(state);
  return spans.length > 0 && spans.every((span) => enclosing(state, mark, span) !== null);
}

/**
 * 선택을 서식 기호로 감싸거나, 모든 범위가 이미 그 서식이면 그 서식의 기호만 뗀다. 다른 서식 기호는 건드리지 않는다.
 * 일부 줄만 서식이 있으면 나머지 줄에 걸어 맞춘다(문서 편집기의 일반 동작).
 */
/** 바뀐 문서에서 같은 글자를 고른 채로 둔다. 선택 경계에 붙은 기호는 선택 밖으로 밀어낸다. */
const keepInside = (changes: ChangeSet, { anchor, head }: SelectionRange) => {
  const forward = head >= anchor;
  return { anchor: changes.mapPos(anchor, forward ? 1 : -1), head: changes.mapPos(head, forward ? -1 : 1) };
};

const toggleInlineMark = (mark: InlineMark) => (view: EditorView) => {
  if (view.composing) return false;
  const { state } = view;
  const spans = targets(state);
  if (!spans.length) return false;
  const found = spans.map((span) => enclosing(state, mark, span));
  if (found.every(Boolean)) {
    const changes = state.changes(found.flatMap((item) => item ? [item.open, item.close] : []));
    // 기호만 떼고 원래 고른 글자(빈 선택이면 커서)를 그대로 지킨다.
    view.dispatch({ changes, selection: keepInside(changes, state.selection.main), scrollIntoView: true });
  } else if (spans.length === 1) {
    const span = spans[0];
    const result = span.from === span.to ? { change: { from: span.from, insert: wrapWith(mark, PLACEHOLDER).text }, from: span.from, wrapped: wrapWith(mark, PLACEHOLDER) } : wrapSpan(state, mark, span);
    const [start, end] = result.wrapped.select;
    view.dispatch({ changes: result.change, selection: { anchor: result.from + start, head: result.from + end }, scrollIntoView: true });
  } else {
    const changes = state.changes(spans.flatMap((span, index) => found[index] ? [] : [wrapSpan(state, mark, span).change]));
    // 여러 줄은 감싼 기호까지 고른 채 둬 같은 버튼을 다시 누르면 바로 풀리게 한다.
    const { from, to } = state.selection.main;
    view.dispatch({ changes, selection: { anchor: changes.mapPos(from, -1), head: changes.mapPos(to, 1) }, scrollIntoView: true });
  }
  view.focus?.();
  return true;
};

export const markCommand = (mark: InlineMark): FormatCommand => ({ run: toggleInlineMark(mark), isActive: (state) => isMarkActive(state, mark) });
