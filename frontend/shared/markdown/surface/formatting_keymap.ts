import type { EditorView } from '@codemirror/view';
import { continueListItem, handleListKey } from './list_markers';
import { commitCodeFence } from './fence_input';
import { toggleInlineMark as wrap } from './inline_toggle';
import { editorKey, FORMAT_IDS, FORMATS, type FormatId } from '../format_commands';

const linePrefix = (prefix: string) => (view: EditorView) => {
  if (view.composing) return false;
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const text = line.text;
  const existing = /^(?:#{1,2}\s+|[-*+]\s+|\d+[.)]\s+|[-*+]\s+\[[ x/]]\s+)/.exec(text)?.[0] ?? '';
  const insert = text.startsWith(prefix) ? text.slice(prefix.length) : `${prefix}${text.slice(existing.length)}`;
  view.dispatch({ changes: { from: line.from, to: line.to, insert } }); view.focus(); return true;
};

/** 서식 명령 실행기. 단축키와 서식 메뉴가 같은 함수를 쓴다. */
export const FORMAT_RUNNERS: Readonly<Record<FormatId, (view: EditorView) => boolean>> = {
  heading1: linePrefix('# '), heading2: linePrefix('## '),
  bold: wrap('**'), italic: wrap('*'), underline: wrap('<u>', '</u>'), strike: wrap('~~'),
  link: wrap('[', '](https://example.com)'),
  numbered: linePrefix('1. '), bullet: linePrefix('- '), checklist: linePrefix('- [ ] '),
};

export function formattingKeymap() {
  const mark = (regexp: RegExp, replacement: (match: RegExpExecArray) => string) => (view: EditorView) => {
    if (view.composing) return false;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const match = regexp.exec(line.text);
    if (!match) return false;
    view.dispatch({ changes: { from: line.from, to: line.to, insert: replacement(match) } }); view.focus(); return true;
  };
  return [
    ...FORMAT_IDS.map((id) => ({ key: editorKey(FORMATS[id].key), run: FORMAT_RUNNERS[id] })),
    { key: 'Enter', run: commitCodeFence },
    { key: 'Shift-Enter', run: (view: EditorView) => commitCodeFence(view) || continueListItem(view) },
    ...['Enter', 'Backspace', 'Delete', 'Tab', 'Shift-Tab', 'Home', 'ArrowLeft'].map((key) => ({ key, run: (view: EditorView) => handleListKey(view, key) })),
    { key: 'Mod-Enter', run: mark(/^(\s*[-*+]\s+\[)([ x/])(\])/, (match) => `${match[1]}${match[2].toLowerCase() === 'x' ? ' ' : 'x'}${match[3]}`) },
  ];
}
