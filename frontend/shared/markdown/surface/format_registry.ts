import type { EditorState } from '@codemirror/state';
import { FORMAT_IDS, type FormatId } from '../format_commands';
import type { FormatCommand } from './format_command';
import { markCommand, type Wrapped } from './inline_toggle';
import { lineCommand } from './line_toggle';

const URL_PLACEHOLDER = 'https://example.com';
const URL_LIKE = /^(?:https?:\/\/|www\.)\S+$/;

/**
 * 링크 감싸기 전략: 다음에 사용자가 채울 자리를 고른다. 이름을 골랐으면 주소 자리(붙여 넣기만 하면 끝),
 * 주소를 골랐으면 주소를 그대로 넣고 이름 자리를 고른다.
 */
const wrapLink = (text: string): Wrapped => URL_LIKE.test(text)
  ? { text: `[${text}](${text})`, select: [1, 1 + text.length] }
  : { text: `[${text}](${URL_PLACEHOLDER})`, select: [text.length + 3, text.length + 3 + URL_PLACEHOLDER.length] };

/**
 * 서식 id → 명령의 단일 등록부. 이름·단축키·아이콘은 format_commands(데이터), 동작은 여기(편집기 결합)가 맡는다.
 * Record<FormatId, …>라서 서식을 추가하고 동작을 빠뜨리면 타입 검사가 실패한다.
 */
export const FORMAT_COMMANDS: Readonly<Record<FormatId, FormatCommand>> = {
  heading1: lineCommand({ prefix: () => '# ', match: /^#\s+/ }),
  heading2: lineCommand({ prefix: () => '## ', match: /^##\s+/ }),
  bold: markCommand({ left: '**', node: 'StrongEmphasis' }),
  italic: markCommand({ left: '*', node: 'Emphasis' }),
  underline: markCommand({ left: '<u>', right: '</u>' }),
  strike: markCommand({ left: '~~', node: 'Strikethrough' }),
  link: markCommand({ left: '[', right: `](${URL_PLACEHOLDER})`, node: 'Link', wrap: wrapLink }),
  numbered: lineCommand({ prefix: (index) => `${index + 1}. `, match: /^\d+[.)]\s+/ }),
  bullet: lineCommand({ prefix: () => '- ', match: /^[-*+]\s+(?!\[[ xX/]]\s)/ }),
  checklist: lineCommand({ prefix: () => '- [ ] ', match: /^[-*+]\s+\[[ xX/]]\s+/ }),
};

/** 이 상태에서 켜져 있는 서식. 하단 줄 서식·선택 도구 모음의 눌림 표시가 같은 판정을 쓴다. */
export const activeFormats = (state: EditorState, ids: readonly FormatId[] = FORMAT_IDS): ReadonlySet<FormatId> =>
  new Set(ids.filter((id) => FORMAT_COMMANDS[id].isActive(state)));
