import { expect, test } from 'vitest';
import { editorKey, FORMAT_COMMANDS, FORMAT_MENU_GROUPS, menuHint } from './format_commands';
import { FORMAT_RUNNERS, formattingKeymap } from './surface/formatting_keymap';

test('서식 명령의 도움말 키를 편집기 키와 메뉴 힌트로 바꾼다', () => {
  expect(FORMAT_COMMANDS.map(({ key }) => editorKey(key))).toEqual(['Mod-1', 'Mod-2', 'Mod-b', 'Mod-i', 'Mod-u', 'Mod-Shift-x', 'Mod-k', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-Shift-9']);
  expect(menuHint('Ctrl+Shift+X')).toBe('Ctrl ⇧ X');
});

test('모든 서식 명령이 단축키와 실행기를 갖고 메뉴는 등록된 명령만 쓴다', () => {
  const keys = formattingKeymap().map(({ key }) => key);
  for (const { id, key } of FORMAT_COMMANDS) {
    expect(keys).toContain(editorKey(key));
    expect(FORMAT_RUNNERS[id]).toBeTypeOf('function');
  }
  const ids = new Set(FORMAT_COMMANDS.map(({ id }) => id));
  expect(FORMAT_MENU_GROUPS.flat().every((id) => ids.has(id))).toBe(true);
});
