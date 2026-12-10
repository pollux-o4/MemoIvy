import type { IconName } from '../Icon';

/** 서식 명령의 단일 출처. 편집기 단축키·서식 메뉴·단축키 도움말이 모두 이 목록에서 만든다. */
export type FormatCommand = Readonly<{
  id: FormatId;
  label: string;
  /** 도움말에 보이는 Markdown 문법. */
  syntax: string;
  /** 도움말 표기(`Ctrl+Shift+7`). 편집기 키 바인딩은 `editorKey`로 바꿔 쓴다. */
  key: string;
  icon: IconName;
}>;

export type FormatId = 'heading1' | 'heading2' | 'bold' | 'italic' | 'underline' | 'strike' | 'link' | 'numbered' | 'bullet' | 'checklist';

const command = (id: FormatId, label: string, syntax: string, key: string, icon: IconName = id as IconName): FormatCommand => ({ id, label, syntax, key, icon });

export const FORMAT_COMMANDS: readonly FormatCommand[] = [
  command('heading1', '제목', '# 제목', 'Ctrl+1'),
  command('heading2', '소제목', '## 소제목', 'Ctrl+2'),
  command('bold', '굵게', '**글자**', 'Ctrl+B'),
  command('italic', '기울임', '*글자*', 'Ctrl+I'),
  command('underline', '밑줄', '<u>글자</u>', 'Ctrl+U'),
  command('strike', '취소선', '~~글자~~', 'Ctrl+Shift+X'),
  command('link', '링크', '[이름](주소)', 'Ctrl+K'),
  command('numbered', '번호 목록', '1. 항목', 'Ctrl+Shift+7'),
  command('bullet', '글머리표', '- 항목', 'Ctrl+Shift+8'),
  command('checklist', '체크 목록', '- [ ] 할 일', 'Ctrl+Shift+9'),
];

/** 서식 메뉴의 묶음: 제목 · 글자 · 목록. 링크는 주소를 직접 적어야 해 메뉴에 두지 않는다. */
export const FORMAT_MENU_GROUPS: readonly (readonly FormatId[])[] = [
  ['heading1', 'heading2'],
  ['bold', 'italic', 'underline', 'strike'],
  ['bullet', 'numbered', 'checklist'],
];

export const formatCommand = (id: FormatId): FormatCommand => FORMAT_COMMANDS.find((item) => item.id === id) as FormatCommand;

/** `Ctrl+Shift+X` → CodeMirror `Mod-Shift-x`. */
export const editorKey = (key: string): string => key.split('+').map((part) => part === 'Ctrl' ? 'Mod' : part.length === 1 ? part.toLowerCase() : part).join('-');

/** `Ctrl+Shift+7` → 메뉴 힌트 `Ctrl ⇧ 7`. */
export const menuHint = (key: string): string => key.split('+').map((part) => part === 'Shift' ? '⇧' : part).join(' ');
