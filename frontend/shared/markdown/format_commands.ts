import type { IconName } from '../Icon';
import { t } from '../i18n';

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
  heading1: { label: t('format.heading1'), syntax: t('format.heading1.syntax'), key: 'Ctrl+1', icon: 'heading1' },
  heading2: { label: t('format.heading2'), syntax: t('format.heading2.syntax'), key: 'Ctrl+2', icon: 'heading2' },
  bold: { label: t('format.bold'), syntax: t('format.bold.syntax'), key: 'Ctrl+B', icon: 'bold' },
  italic: { label: t('format.italic'), syntax: t('format.italic.syntax'), key: 'Ctrl+I', icon: 'italic' },
  underline: { label: t('format.underline'), syntax: t('format.underline.syntax'), key: 'Ctrl+U', icon: 'underline' },
  strike: { label: t('format.strike'), syntax: t('format.strike.syntax'), key: 'Ctrl+Shift+X', icon: 'strike' },
  link: { label: t('format.link'), syntax: t('format.link.syntax'), key: 'Ctrl+K', icon: 'link' },
  numbered: { label: t('format.numbered'), syntax: t('format.numbered.syntax'), key: 'Ctrl+Shift+7', icon: 'numbered' },
  bullet: { label: t('format.bullet'), syntax: t('format.bullet.syntax'), key: 'Ctrl+Shift+8', icon: 'bullet' },
  checklist: { label: t('format.checklist'), syntax: t('format.checklist.syntax'), key: 'Ctrl+Shift+9', icon: 'checklist' },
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
