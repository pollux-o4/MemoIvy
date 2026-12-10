import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { expect, test } from 'vitest';
import { editorKey, FORMAT_IDS, FORMATS, LINE_FORMATS, menuHint, SELECTION_FORMATS } from './format_commands';
import { formattingKeymap } from './surface/formatting_keymap';
import { FORMAT_COMMANDS } from './surface/format_registry';

/** DOM 없이 상태만 바꾸는 최소 편집기(block_editing.test와 같은 방식). */
function editor(doc: string, anchor: number, head = anchor) {
  let state = EditorState.create({ doc, selection: { anchor, head }, extensions: [markdown({ base: markdownLanguage })] });
  return { get state() { return state; }, composing: false, focus() {},
    dispatch(...specs: TransactionSpec[]) { state = state.update(...specs).state; },
  } as unknown as EditorView;
}

test('서식 명령의 도움말 키를 편집기 키와 메뉴 힌트로 바꾼다', () => {
  expect(FORMAT_IDS.map((id) => editorKey(FORMATS[id].key))).toEqual(['Mod-1', 'Mod-2', 'Mod-b', 'Mod-i', 'Mod-u', 'Mod-Shift-x', 'Mod-k', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-Shift-9']);
  expect(menuHint('Ctrl+Shift+X')).toBe('Ctrl ⇧ X');
});

test('모든 서식 명령이 단축키를 갖고 선택 도구 모음과 하단 줄 서식은 겹치지 않는다', () => {
  const keys = formattingKeymap().map(({ key }) => key);
  for (const id of FORMAT_IDS) expect(keys).toContain(editorKey(FORMATS[id].key));
  expect(SELECTION_FORMATS.some((id) => LINE_FORMATS.includes(id))).toBe(false);
});

test('줄 서식은 같은 서식이면 떼고 다른 줄 서식이면 바꿔 달며, 눌림 판정은 서로 배타적이다', () => {
  const view = editor('- [x] 우유', 3);
  expect(LINE_FORMATS.filter((id) => FORMAT_COMMANDS[id].isActive(view.state))).toEqual(['checklist']);
  FORMAT_COMMANDS.bullet.run(view);
  expect(view.state.doc.toString()).toBe('- 우유');
  expect(LINE_FORMATS.filter((id) => FORMAT_COMMANDS[id].isActive(view.state))).toEqual(['bullet']);
  FORMAT_COMMANDS.bullet.run(view);
  expect(view.state.doc.toString()).toBe('우유');
});

test('선택한 글자가 서식 기호 안에 있으면 그 글자 서식이 켜진 것으로 본다', () => {
  const view = editor('가 **굵게** 나', 4, 6);
  expect(FORMAT_COMMANDS['bold'].isActive(view.state)).toBe(true);
  expect(FORMAT_COMMANDS['italic'].isActive(view.state)).toBe(false);
  // 굵은 기울임 `***글자***`에서는 두 서식이 모두 켜져 보인다.
  expect(['bold', 'italic'].map((id) => FORMAT_COMMANDS[id as 'bold'].isActive(editor('***굵기울***', 3, 6).state))).toEqual([true, true]);
});

test('줄 서식은 고른 줄 전부에 걸리고 번호 목록은 차례로 매기며, 빈 줄은 건너뛴다', () => {
  const doc = '우유\n달걀\n\n빵';
  const view = editor(doc, 0, doc.length);
  FORMAT_COMMANDS.numbered.run(view);
  expect(view.state.doc.toString()).toBe('1. 우유\n2. 달걀\n\n3. 빵');
  expect(FORMAT_COMMANDS['numbered'].isActive(view.state)).toBe(true);
  FORMAT_COMMANDS.numbered.run(view);
  expect(view.state.doc.toString()).toBe(doc);
});

test('줄 서식은 들여쓰기와 인용 표식을 지키고 그 뒤의 목록 표식만 바꾼다', () => {
  const nested = editor('- 상위\n  - [ ] 하위\n    - 손자', 12);
  expect(FORMAT_COMMANDS['checklist'].isActive(nested.state)).toBe(true);
  FORMAT_COMMANDS.bullet.run(nested);
  expect(nested.state.doc.toString()).toBe('- 상위\n  - 하위\n    - 손자');
  const quote = editor('> - 인용 목록', 5);
  expect(FORMAT_COMMANDS['bullet'].isActive(quote.state)).toBe(true);
  FORMAT_COMMANDS.bullet.run(quote);
  expect(quote.state.doc.toString()).toBe('> 인용 목록');
});

test('여러 깊이의 줄에 번호 목록을 걸면 깊이마다 따로 번호를 매긴다', () => {
  const doc = '가\n  나\n  다\n라';
  const view = editor(doc, 0, doc.length);
  FORMAT_COMMANDS.numbered.run(view);
  expect(view.state.doc.toString()).toBe('1. 가\n  1. 나\n  2. 다\n2. 라');
});

test('코드 블록 안에서는 줄 서식을 걸지 않는다', () => {
  const doc = '```\nconst a = 1;\n```';
  const view = editor(doc, 6);
  expect(FORMAT_COMMANDS.checklist.run(view)).toBe(false);
  expect(view.state.doc.toString()).toBe(doc);
});

const selectedText = (view: EditorView) => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);

test('링크를 걸면 주소 자리가 선택되어 바로 붙여 넣을 수 있다', () => {
  const view = editor('배포 문서 확인', 0, 5);
  FORMAT_COMMANDS.link.run(view);
  expect(view.state.doc.toString()).toBe('[배포 문서](https://example.com) 확인');
  expect(selectedText(view)).toBe('https://example.com');
});

test('고른 글자가 주소면 주소 자리에 넣고 이름 자리를 고른다', () => {
  const view = editor('https://a.example.com/x', 0, 23);
  FORMAT_COMMANDS.link.run(view);
  expect(view.state.doc.toString()).toBe('[https://a.example.com/x](https://a.example.com/x)');
  expect(selectedText(view)).toBe('https://a.example.com/x');
  expect(view.state.selection.main.from).toBe(1);
});

test('이미 있는 링크 안에서 누르면 링크를 풀고 이름만 남긴다(겹쳐 감싸지 않는다)', () => {
  const view = editor('[문서](https://docs.example.com/a) 끝', 1, 3);
  expect(FORMAT_COMMANDS['link'].isActive(view.state)).toBe(true);
  FORMAT_COMMANDS.link.run(view);
  expect(view.state.doc.toString()).toBe('문서 끝');
  expect(selectedText(view)).toBe('문서');
});

test('빈 줄에 줄 서식을 걸면 커서가 표식 뒤에 와서 바로 이어 쓸 수 있다', () => {
  const view = editor('', 0);
  FORMAT_COMMANDS.checklist.run(view);
  expect(view.state.doc.toString()).toBe('- [ ] ');
  expect(view.state.selection.main.head).toBe(6);
  const middle = editor('우유', 0);
  FORMAT_COMMANDS.bullet.run(middle);
  expect(middle.state.selection.main.head).toBe(2);
});
