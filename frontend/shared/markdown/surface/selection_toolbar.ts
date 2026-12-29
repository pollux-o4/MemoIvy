import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { EditorView, keymap, showTooltip, type Tooltip, type TooltipView, tooltips, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { iconMarkup } from '../../Icon';
import { FORMATS, type FormatId, formatTitle, SELECTION_FORMATS } from '../format_commands';
import { activeFormats, FORMAT_COMMANDS } from './format_registry';
import { canFormatSelection } from './inline_toggle';
import './selection_toolbar.css';
import { t } from '../../i18n';

type End = 'head' | 'anchor';

const dismiss = StateEffect.define<null>();
/** 도구 모음을 붙일 선택 끝. 화면에 보이는 끝을 보기 측정 단계가 정해 알려 준다. */
const pinEnd = StateEffect.define<End>();

/**
 * 글자를 선택하면 선택 옆에 글자 서식 도구 모음을 띄운다. 위치·뒤집기는 CodeMirror tooltip이 맡는다.
 * 기본은 끝낸 자리(head)다: 끌어 고르면 늘 시선과 마우스 옆이다. Ctrl+A처럼 끝낸 자리가 화면 밖이면 보이는 시작점(anchor)에 붙는다.
 * 선택의 위쪽 끝에 붙으면 그 줄 위, 아래쪽 끝이면 그 줄 아래에 둬 고른 글자를 가리지 않는다(한 줄 선택은 늘 위).
 */
const toolbarFor = (state: EditorState, end: End): Tooltip | null => {
  const range = state.selection.main;
  // 코드 안은 서식 기호가 글자 그대로 남아 코드를 바꾸므로 도구 모음을 띄우지 않는다.
  if (range.empty || !canFormatSelection(state)) return null;
  const pos = range[end];
  const oneLine = state.doc.lineAt(range.from).number === state.doc.lineAt(range.to).number;
  return { pos, above: oneLine || pos === range.from, create: createToolbar };
};

type ToolbarState = Readonly<{ end: End; tooltip: Tooltip | null }>;

const toolbarField = StateField.define<ToolbarState>({
  create: (state) => ({ end: 'head', tooltip: toolbarFor(state, 'head') }),
  update(value, tr) {
    if (tr.effects.some((effect) => effect.is(dismiss))) return { end: 'head', tooltip: null };
    const pinned = tr.effects.find((effect) => effect.is(pinEnd))?.value as End | undefined;
    if (pinned && pinned !== value.end) return { end: pinned, tooltip: toolbarFor(tr.state, pinned) };
    // 선택이 새로 바뀌면 다시 끝낸 자리부터 시도한다.
    if (tr.selection) return { end: 'head', tooltip: toolbarFor(tr.state, 'head') };
    // 선택은 그대로 두고 문서만 바뀌면(링크 주소 저장 등) 떠 있던 도구 모음만 다시 잰다. Esc로 닫은 것은 선택이 바뀔 때까지 닫혀 있다.
    return tr.docChanged && value.tooltip ? { end: value.end, tooltip: toolbarFor(tr.state, value.end) } : value;
  },
  provide: (field) => showTooltip.from(field, (value) => value.tooltip),
});

function createToolbar(view: EditorView): TooltipView {
  const dom = document.createElement('div');
  dom.className = 'md-selection-toolbar';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', t('format.inlineToolbar'));
  const buttons = SELECTION_FORMATS.map((id: FormatId) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = formatTitle(id);
    button.setAttribute('aria-label', FORMATS[id].label);
    button.innerHTML = iconMarkup(FORMATS[id].icon, 16);
    // 누르는 순간 편집기 포커스·선택을 지켜 연달아 적용할 수 있게 한다.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => FORMAT_COMMANDS[id].run(view));
    dom.append(button);
    return [id, button] as const;
  });
  const refresh = (state: EditorState) => {
    const active = activeFormats(state, SELECTION_FORMATS);
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(active.has(id)));
  };
  refresh(view.state);
  // 선택 글자와 4px 띄운다(위·아래로 뒤집혀도 같은 간격). 첫 줄 아래 항목에서도 위쪽 여백 안에 들어가 다음 줄을 가리지 않는다.
  return { dom, offset: { x: 0, y: 4 }, update: (update) => refresh(update.state) };
}

/**
 * 마우스로 끄는 동안은 숨기고 놓았을 때 보인다. 선택이 바뀔 때마다 상태를 고치지 않도록 클래스로만 가린다.
 * 선택·스크롤·크기가 바뀌면 어느 선택 끝이 보이는지 재서 도구 모음을 그쪽에 붙인다.
 */
const toolbarPlacement = ViewPlugin.fromClass(class {
  private readonly up = () => this.view.dom.classList.remove('is-selecting');
  private readonly down = (event: MouseEvent) => { if (event.button === 0) this.view.dom.classList.add('is-selecting'); };
  constructor(private readonly view: EditorView) {
    view.contentDOM.addEventListener('mousedown', this.down);
    document.addEventListener('mouseup', this.up);
  }
  update(update: ViewUpdate) {
    if (!update.state.field(toolbarField).tooltip) return;
    if (update.selectionSet || update.viewportChanged || update.geometryChanged) this.view.requestMeasure({ key: this, read: visibleEnd, write: (end, view) => {
      // 측정 단계 안에서는 상태를 바꿀 수 없으므로, 측정이 끝난 직후 같은 판정이 아직 유효할 때만 보낸다.
      if (end !== view.state.field(toolbarField).end) queueMicrotask(() => {
        const current = view.state.field(toolbarField);
        if (current.tooltip && current.end !== end) view.dispatch({ effects: pinEnd.of(end) });
      });
    } });
  }
  destroy() {
    this.view.contentDOM.removeEventListener('mousedown', this.down);
    document.removeEventListener('mouseup', this.up);
  }
});

/** 끝낸 자리가 보이면 head, 아니고 시작점이 보이면 anchor. 둘 다 안 보이면 head(도구 모음은 숨는다). */
function visibleEnd(view: EditorView): End {
  const space = clippingRect(view);
  const visible = (pos: number) => {
    const rect = view.coordsAtPos(pos);
    return !!rect && rect.bottom > space.top && rect.top < space.bottom;
  };
  const { head, anchor } = view.state.selection.main;
  return !visible(head) && visible(anchor) ? 'anchor' : 'head';
}

/**
 * 툴팁이 쓸 수 있는 공간: 창 전체가 아니라 편집기를 자르는 가장 가까운 스크롤 상자. 그래야 맨 윗줄을 골랐을 때
 * 머리줄 뒤로 숨지 않고 선택 아래로 뒤집힌다.
 */
function clippingRect(view: EditorView): DOMRect {
  for (let node = view.dom.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY !== 'visible') return node.getBoundingClientRect();
  }
  return new DOMRect(0, 0, innerWidth, innerHeight);
}

export const selectionToolbar: Extension = [
  tooltips({ tooltipSpace: clippingRect }),
  toolbarField,
  toolbarPlacement,
  keymap.of([{ key: 'Escape', run: (view) => {
    if (!view.state.field(toolbarField).tooltip) return false;
    view.dispatch({ effects: dismiss.of(null) });
    return true;
  } }]),
];
