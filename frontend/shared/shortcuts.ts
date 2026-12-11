import { FORMAT_IDS, FORMATS } from './markdown/format_commands';
import { t } from './i18n';

/** 편집 단축키 안내 데이터의 단일 출처: [뜻, Markdown 문법, 키들]. */
export type ShortcutRow = readonly [meaning: string, syntax: string, keys: readonly string[]];
export type ShortcutSection = readonly [title: string, rows: readonly ShortcutRow[]];

export const NOTE_SHORTCUTS: readonly ShortcutSection[] = [
  [t('help.section.app'), [[t('help.newNote'), '', ['Ctrl+N']], [t('help.searchList'), '', ['Ctrl+F']], [t('help.closeWindow'), '', ['Ctrl+W']], [t('help.thisGuide'), '', ['F1']]]],
  [t('help.section.format'), FORMAT_IDS.map((id): ShortcutRow => { const { label, syntax, key } = FORMATS[id]; return [label, syntax, [key]]; })],
  [t('help.section.edit'), [[t('help.toggleOrOpen'), '', ['Ctrl+Enter']], [t('help.viewSource'), '', ['Ctrl+Shift+M']], [t('help.undo'), '', ['Ctrl+Z']], [t('help.redo'), '', ['Ctrl+Shift+Z']]]],
];

/** 가지 개요 목록 안에서 쓰는 키. 인스펙터 안내 패널과 도움말 창이 같이 쓴다. */
export const OUTLINE_SHORTCUTS: readonly ShortcutRow[] = [
  [t('help.indent'), '', ['Tab']], [t('help.outdent'), '', ['Shift+Tab']], [t('help.reorder'), '', ['Alt+↑↓']], [t('help.moveElsewhere'), '', [t('key.drag')]],
];

/** 카드 열기 동작의 이름·키. 도움말 표와 카드 메뉴·인스펙터(openActions)가 함께 쓴다. */
export const OPEN_COMMANDS = {
  note: { label: t('open.note'), key: 'Enter' },
  enterProject: { label: t('open.enterProject'), key: 'Enter' },
  projectAsNote: { label: t('open.projectAsNote'), key: 'Shift+Enter' },
} as const;
const { note, enterProject, projectAsNote } = OPEN_COMMANDS;

const CONNECT_NEXT: ShortcutRow = [t('help.connectNext'), '', ['Ctrl+L']];

export const CANVAS_SHORTCUTS: readonly ShortcutSection[] = [
  [t('help.section.canvasSelect'), [
    [note.label, '', [t('key.doubleClick'), note.key]], [t('help.addToSelection'), '', [t('key.shiftClick')]], [t('help.selectAll'), '', ['Ctrl+A']], [t('help.deselect'), '', ['Esc']],
    [t('help.deleteSelected'), '', ['Delete', 'Backspace']], [t('help.markDone'), '', ['Ctrl+Enter']], CONNECT_NEXT, [t('help.copyCut'), '', ['Ctrl+C', 'Ctrl+X']], [t('help.paste'), '', ['Ctrl+V']], [t('help.duplicate'), '', ['Ctrl+D']], [t('help.rename'), '', ['F2']], [t('help.cardMenu'), '', [t('key.rightClick'), 'Shift+F10']], [t('help.move'), '', [t('key.arrows')]], [t('help.moveFar'), '', [t('key.shiftArrows')]],
  ]],
  [t('outline.title'), OUTLINE_SHORTCUTS],
  [t('help.section.canvasView'), [[t('canvas.fit'), '', ['Shift+1']], [t('help.fitSelection'), '', ['Shift+2']], [t('help.zoomInOut'), '', ['Ctrl++', 'Ctrl+-']], [t('canvas.actualSize'), '', ['Ctrl+0']], [t('help.panBoard'), '', [t('key.spaceDrag')]]]],
  [t('kind.project'), [[enterProject.label, '', [t('key.doubleClick'), enterProject.key]], [projectAsNote.label, '', [projectAsNote.key]], [t('help.leaveProject'), '', ['Esc', 'Alt+↑']], [t('canvas.group'), '', ['Alt+G']], [t('canvas.lift'), '', ['Alt+Shift+G']]]],
  [t('help.section.canvasAlign'), [
    [t('help.alignHorizontal'), '', ['Alt+A', 'Alt+H', 'Alt+D']], [t('help.alignVertical'), '', ['Alt+W', 'Alt+V', 'Alt+S']],
    [t('help.distribute'), '', ['Alt+Shift+H', 'Alt+Shift+V']], [t('align.grid'), '', ['Alt+T']], [t('align.flow'), '', ['Alt+F']],
  ]],
];

/** 처음 보는 사람에게 먼저 보일 기본 동작: [뜻, 키들, 움직임 그림]. 나머지는 위 전체 목록에서 펼쳐 본다. */
export type Essential = readonly [meaning: string, keys: readonly string[], demo?: 'drag' | 'connect' | 'pan' | 'open'];
export const NOTE_ESSENTIALS: readonly Essential[] = [
  [t('help.newNote'), ['Ctrl+N']], [t('format.checklist'), ['Ctrl+Shift+9']], [t('format.bold'), ['Ctrl+B']], [t('help.undo'), ['Ctrl+Z']],
];
export const CANVAS_ESSENTIALS: readonly Essential[] = [
  [t('help.moveCard'), [t('key.drag')], 'drag'], [CONNECT_NEXT[0], [t('key.handleDrag'), ...CONNECT_NEXT[2]], 'connect'],
  [t('help.panBoard'), [t('key.spaceDrag')], 'pan'], [note.label, [t('key.doubleClick'), note.key], 'open'],
];
