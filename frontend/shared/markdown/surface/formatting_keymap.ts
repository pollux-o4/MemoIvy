import type { EditorView } from '@codemirror/view';
import { continueListItem, handleListKey } from './list_markers';
import { commitCodeFence } from './fence_input';
import { FORMAT_COMMANDS } from './format_registry';
import { editorKey, FORMAT_IDS, FORMATS } from '../format_commands';

export function formattingKeymap() {
  const mark = (regexp: RegExp, replacement: (match: RegExpExecArray) => string) => (view: EditorView) => {
    if (view.composing) return false;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const match = regexp.exec(line.text);
    if (!match) return false;
    view.dispatch({ changes: { from: line.from, to: line.to, insert: replacement(match) } }); view.focus(); return true;
  };
  return [
    ...FORMAT_IDS.map((id) => ({ key: editorKey(FORMATS[id].key), run: FORMAT_COMMANDS[id].run })),
    { key: 'Enter', run: commitCodeFence },
    { key: 'Shift-Enter', run: (view: EditorView) => commitCodeFence(view) || continueListItem(view) },
    ...['Enter', 'Backspace', 'Delete', 'Tab', 'Shift-Tab', 'Home', 'ArrowLeft'].map((key) => ({ key, run: (view: EditorView) => handleListKey(view, key) })),
    { key: 'Mod-Enter', run: mark(/^(\s*[-*+]\s+\[)([ x/])(\])/, (match) => `${match[1]}${match[2].toLowerCase() === 'x' ? ' ' : 'x'}${match[3]}`) },
  ];
}
