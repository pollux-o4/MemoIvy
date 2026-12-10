import type { IconName } from '../Icon';

type FormatSpec = Readonly<{
  label: string;
  /** 도움말에 보이는 Markdown 문법. */
  syntax: string;
  /** 도움말 표기(`Ctrl+Shift+7`). 편집기 키는 `editorKey`, 메뉴 힌트는 `menuHint`로 바꿔 쓴다. */
  key: string;
  icon: IconName;
}>;

/**
 * 서식 명령의 단일 출처. id가 곧 키라서 조회는 O(1)이고, 실행기 표(`FORMAT_RUNNERS`)는 같은 키 집합을 타입으로 강제받는다.
 * 선언 순서가 도움말 표의 순서다. 편집기 의존이 없는 순수 데이터라 도움말 창도 가볍게 가져다 쓴다.
 */
export const FORMATS = {
  heading1: { label: '제목', syntax: '# 제목', key: 'Ctrl+1', icon: 'heading1' },
  heading2: { label: '소제목', syntax: '## 소제목', key: 'Ctrl+2', icon: 'heading2' },
  bold: { label: '굵게', syntax: '**글자**', key: 'Ctrl+B', icon: 'bold' },
  italic: { label: '기울임', syntax: '*글자*', key: 'Ctrl+I', icon: 'italic' },
  underline: { label: '밑줄', syntax: '<u>글자</u>', key: 'Ctrl+U', icon: 'underline' },
  strike: { label: '취소선', syntax: '~~글자~~', key: 'Ctrl+Shift+X', icon: 'strike' },
  link: { label: '링크', syntax: '[이름](주소)', key: 'Ctrl+K', icon: 'link' },
  numbered: { label: '번호 목록', syntax: '1. 항목', key: 'Ctrl+Shift+7', icon: 'numbered' },
  bullet: { label: '글머리표', syntax: '- 항목', key: 'Ctrl+Shift+8', icon: 'bullet' },
  checklist: { label: '체크 목록', syntax: '- [ ] 할 일', key: 'Ctrl+Shift+9', icon: 'checklist' },
} as const satisfies Record<string, FormatSpec>;

export type FormatId = keyof typeof FORMATS;

export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];

/** 글자를 선택하면 선택 위에 뜨는 도구 모음의 서식. */
export const SELECTION_FORMATS: readonly FormatId[] = ['bold', 'italic', 'underline', 'strike', 'link'];

/** 선택 없이 커서 줄에 거는 서식. 편집 창 하단 상태 줄에 늘 보인다. 체크 목록이 메모에서 가장 자주 쓰여 맨 앞이다. */
export const LINE_FORMATS: readonly FormatId[] = ['checklist', 'bullet', 'numbered', 'heading1'];

/** 툴팁 문구: `굵게 (Ctrl B)`. */
export const formatTitle = (id: FormatId): string => `${FORMATS[id].label} (${menuHint(FORMATS[id].key)})`;

/** `Ctrl+Shift+X` → CodeMirror `Mod-Shift-x`. */
export const editorKey = (key: string): string => key.split('+').map((part) => part === 'Ctrl' ? 'Mod' : part.length === 1 ? part.toLowerCase() : part).join('-');

/** `Ctrl+Shift+7` → 메뉴 힌트 `Ctrl ⇧ 7`. */
export const menuHint = (key: string): string => key.split('+').map((part) => part === 'Shift' ? '⇧' : part).join(' ');
