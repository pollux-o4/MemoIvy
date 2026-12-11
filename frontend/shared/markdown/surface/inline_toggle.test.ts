import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { expect, test } from 'vitest';
import { type InlineMark, markCommand } from './inline_toggle';

const BOLD: InlineMark = { left: '**', node: 'StrongEmphasis' };
const ITALIC: InlineMark = { left: '*', node: 'Emphasis' };
const STRIKE: InlineMark = { left: '~~', node: 'Strikethrough' };
const UNDERLINE: InlineMark = { left: '<u>', right: '</u>' };

/** 실제 편집기와 같은 GFM 문법으로 서식을 차례로 적용하고 결과 문서·선택 글자를 돌려준다. */
function run(doc: string, anchor: number, head: number, ...marks: InlineMark[]) {
  let state = EditorState.create({ doc, selection: { anchor, head }, extensions: [markdown({ base: markdownLanguage })] });
  const view = { get state() { return state; }, composing: false,
    dispatch(...specs: TransactionSpec[]) { state = state.update(...specs).state; } } as unknown as EditorView;
  for (const mark of marks) markCommand(mark).run(view);
  const { from, to } = state.selection.main;
  const active = marks.length ? markCommand(marks[marks.length - 1]).isActive(state) : false;
  return { doc: state.doc.toString(), selected: state.sliceDoc(from, to), active };
}

test('wraps a selection and keeps the text selected', () => {
  expect(run('a 밑줄 b', 2, 4, UNDERLINE)).toMatchObject({ doc: 'a <u>밑줄</u> b', selected: '밑줄', active: true });
});

test('unwraps when the marks sit just outside the selection (hidden tags)', () => {
  expect(run('a <u>밑줄</u> b', 5, 7, UNDERLINE)).toMatchObject({ doc: 'a 밑줄 b', selected: '밑줄' });
});

test('unwraps when the selection includes the marks', () => {
  expect(run('**굵게**', 0, 6, BOLD)).toMatchObject({ doc: '굵게', selected: '굵게' });
});

test('italic inside bold does not eat the bold marks', () => {
  expect(run('**굵게**', 2, 4, ITALIC).doc).toBe('***굵게***');
});

test('empty selection inserts and selects the whole placeholder', () => {
  expect(run('', 0, 0, UNDERLINE)).toMatchObject({ doc: '<u>텍스트</u>', selected: '텍스트' });
});

test('굵게·기울임을 겹쳐 걸고 같은 버튼으로 하나씩 풀어도 기호가 쌓이지 않는다', () => {
  expect(run('장보기', 0, 3, BOLD, ITALIC, ITALIC)).toMatchObject({ doc: '**장보기**', selected: '장보기' });
  expect(run('장보기', 0, 3, BOLD, ITALIC, BOLD)).toMatchObject({ doc: '*장보기*', selected: '장보기' });
  expect(run('장보기', 0, 3, BOLD, ITALIC, ITALIC, BOLD)).toMatchObject({ doc: '장보기', selected: '장보기' });
  expect(run('장보기', 0, 3, ITALIC, BOLD, STRIKE, BOLD, ITALIC, STRIKE)).toMatchObject({ doc: '장보기', selected: '장보기' });
});

test('커서만 서식 안에 두어도 그 서식을 푼다', () => {
  expect(run('a **굵게** b', 5, 5, BOLD).doc).toBe('a 굵게 b');
});

test('여러 줄 선택은 줄마다 목록 표식 뒤 글자에 서식을 걸고, 다시 누르면 모두 푼다', () => {
  const doc = '- [ ] 우유\n- [ ] 달걀\n\n- [ ] 빵';
  const bolded = run(doc, 2, doc.length, BOLD);
  expect(bolded.doc).toBe('- [ ] **우유**\n- [ ] **달걀**\n\n- [ ] **빵**');
  expect(run(bolded.doc, 0, bolded.doc.length, BOLD).doc).toBe(doc);
});

test('일부 줄만 서식이 있으면 나머지 줄에 걸어 맞춘다', () => {
  expect(run('**가**\n나', 0, 7, BOLD).doc).toBe('**가**\n**나**');
});

test('코드 안에서는 서식 기호를 넣지 않는다', () => {
  expect(run('실행 `npm run build` 확인', 8, 11, BOLD).doc).toBe('실행 `npm run build` 확인');
  expect(run('```\nconst a = 1;\n```', 4, 9, ITALIC).doc).toBe('```\nconst a = 1;\n```');
});

test('중첩 목록·인용 목록·체크 항목을 섞어 골라도 각 줄의 블록 표식 뒤 글자에만 건다', () => {
  const doc = '- 상위\n  - [ ] 하위\n    1. 손자\n> - 인용 목록\n> > 이중 인용';
  const bolded = run(doc, 0, doc.length, BOLD);
  expect(bolded.doc).toBe('- **상위**\n  - [ ] **하위**\n    1. **손자**\n> - **인용 목록**\n> > **이중 인용**');
  expect(run(bolded.doc, 0, bolded.doc.length, BOLD).doc).toBe(doc);
});

test('여러 문법이 섞인 줄 전체를 골라도 기존 서식을 깨지 않고 바깥에 건다', () => {
  const doc = '**굵게** 와 `코드` 와 [링크](https://a.b)';
  expect(run(doc, 0, doc.length, ITALIC).doc).toBe(`*${doc}*`);
});

test('여러 줄에 코드 블록이 끼어 있으면 코드 줄은 건너뛴다', () => {
  const doc = '앞 줄\n```\ncode\n```\n뒤 줄';
  expect(run(doc, 0, doc.length, BOLD).doc).toBe('**앞 줄**\n```\ncode\n```\n**뒤 줄**');
});

test('여러 줄에 서식을 건 직후 그대로 둔 선택에서도 그 서식이 켜진 것으로 보인다', () => {
  expect(run('- 가\n  - 나\n마지막', 0, 13, BOLD)).toMatchObject({ doc: '- **가**\n  - **나**\n**마지막**', active: true });
});

test('커서만 단어 안에 두고 누르면 그 단어 전체에 건다(단어를 다시 고를 필요 없음)', () => {
  expect(run('장보기 목록', 1, 1, BOLD)).toMatchObject({ doc: '**장보기** 목록', selected: '장보기', active: true });
  expect(run('**장보기** 목록', 4, 4, BOLD)).toMatchObject({ doc: '장보기 목록' });
});

test('선택 끝의 공백은 서식 밖에 둔다(`**가 **`는 Markdown에서 굵게가 되지 않는다)', () => {
  expect(run('가 나', 0, 2, BOLD)).toMatchObject({ doc: '**가** 나', selected: '가' });
});

test('이미 일부가 같은 서식이면 기호를 겹치지 않고 하나로 합친다', () => {
  expect(run('**가** 나', 0, '**가** 나'.length, BOLD)).toMatchObject({ doc: '**가 나**', active: true });
  expect(run('가 ~~나~~ 다', 0, '가 ~~나~~ 다'.length, STRIKE)).toMatchObject({ doc: '~~가 나 다~~' });
});
