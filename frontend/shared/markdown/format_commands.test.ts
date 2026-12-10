import { expect, test } from 'vitest';
import { editorKey, FORMAT_IDS, FORMAT_MENU_GROUPS, FORMATS, menuHint } from './format_commands';
import { FORMAT_RUNNERS, formattingKeymap } from './surface/formatting_keymap';

test('서식 명령의 도움말 키를 편집기 키와 메뉴 힌트로 바꾼다', () => {
  expect(FORMAT_IDS.map((id) => editorKey(FORMATS[id].key))).toEqual(['Mod-1', 'Mod-2', 'Mod-b', 'Mod-i', 'Mod-u', 'Mod-Shift-x', 'Mod-k', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-Shift-9']);
  expect(menuHint('Ctrl+Shift+X')).toBe('Ctrl ⇧ X');
});

test('모든 서식 명령이 단축키와 실행기를 갖고 메뉴 항목은 겹치지 않는다', () => {
  const keys = formattingKeymap().map(({ key }) => key);
  for (const id of FORMAT_IDS) {
    expect(keys).toContain(editorKey(FORMATS[id].key));
    expect(FORMAT_RUNNERS[id]).toBeTypeOf('function');
  }
  // 메뉴에는 같은 명령이 두 번 들어가지 않는다.
  const menu = FORMAT_MENU_GROUPS.flat();
  expect(new Set(menu).size).toBe(menu.length);
});
