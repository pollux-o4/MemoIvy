import type { Meta, StoryObj } from '@storybook/react-vite';
import { EditorView } from '@codemirror/view';
import { expect, waitFor, within } from 'storybook/test';
import { App } from './App';
import { createMockBridge } from '../shared/mock_bridge';
import type { DesktopBridge, Note, Snapshot } from '../shared/engine_contract';
import type { NoteColor } from '../shared/model';
import windowKinds from '../../desktop/window_kinds.json';

/**
 * 서식 도구(선택 글자 서식 · 하단 줄 서식)를 실제 사용자가 만들 법한 가장 나쁜 데이터와 환경에 둔다.
 * 시드마다 본문·창 크기·테마·선택 범위만 바꾸고 컴포넌트는 그대로 쓴다(데이터 경계에서만 바꾼다).
 */
type Seed = {
  text: string;
  /** 고를 글자. 줄 번호 범위 `[시작 줄, 끝 줄]`이면 그 줄들을 통째로 고른다. */
  select?: string | readonly [number, number];
  color?: NoteColor;
  theme?: 'light' | 'dark';
  size?: readonly [number, number];
  failSave?: boolean;
  /** 선택 뒤 화면 위치. head: 끝낸 자리가 화면 가운데(끌어 고르기), top: 맨 위에 둔 채(Ctrl+A). */
  view?: 'head' | 'top';
  /** 선택 도구 모음이 떠야 하는지. 코드 안 선택처럼 서식을 걸 수 없으면 false. */
  toolbar?: boolean;
  /** 하단 줄 서식에서 눌려 있어야 하는 버튼 이름. */
  pressed?: readonly string[];
};

const noteId = '00000000-0000-4000-8000-0000000000f1';
const snapshot = ({ text, color = 'yellow' }: Seed): Snapshot => {
  const note: Note = { id: noteId, text, color, modified: 1794583991, canvas: { position: [0, 0], next: [], done: false, parent: null } };
  return { notes: [note], assets: [], revision: 1, savedRevision: 1, preferences: { expandedProjects: [], expandedNotes: [], navigation: {}, autoPrune: false } };
};

function bridgeFor(seed: Seed): DesktopBridge {
  const mock = createMockBridge(snapshot(seed));
  if (!seed.failSave) return mock;
  return { ...mock, async request(op, params) {
    if (op === 'update') throw Object.assign(new Error('저장 공간에 접근할 수 없습니다. 디스크가 가득 찼거나 다른 프로그램이 데이터 파일을 잠그고 있어요.'), { code: 'IO' });
    return mock.request(op, params);
  } };
}

const story = (seed: Seed): StoryObj<typeof App> => ({
  render: () => {
    const [width, height] = seed.size ?? [windowKinds.note.width, windowKinds.note.height];
    return <div className={`theme-${seed.theme ?? 'light'}`} style={{ width, height, margin: '0 auto', background: 'var(--memoivy-bg)' }}>
      <App bridge={bridgeFor(seed)} preview={false} initialScreen="note" initialId={noteId}/>
    </div>;
  },
  play: async ({ canvasElement }) => {
    const content = await waitFor(() => {
      const surface = canvasElement.querySelector<HTMLElement>('.cm-content');
      if (!surface) throw new Error('편집기가 아직 붙지 않았습니다.');
      return surface;
    });
    const view = EditorView.findFromDOM(content) as EditorView;
    if (seed.failSave) view.dispatch({ changes: { from: view.state.doc.length, insert: ' ' } });
    if (!seed.select) return;
    const doc = view.state.doc;
    const [from, to] = typeof seed.select === 'string'
      ? [doc.toString().indexOf(seed.select), doc.toString().indexOf(seed.select) + seed.select.length]
      : [doc.line(seed.select[0]).from, doc.line(seed.select[1]).to];
    view.dispatch({ selection: { anchor: from, head: to },
      effects: seed.view === 'top' ? EditorView.scrollIntoView(0, { y: 'start' }) : EditorView.scrollIntoView(to, { y: 'center' }) });
    view.focus();
    const canvas = within(canvasElement);
    if (seed.toolbar === false) {
      await waitFor(() => expect(canvasElement.querySelector('.md-selection-toolbar')).toBeNull());
    } else {
      await waitFor(() => expect(canvas.getByRole('toolbar', { name: '글자 서식' })).toBeVisible());
    }
    if (seed.pressed) {
      const bar = canvas.getByRole('toolbar', { name: '줄 서식' });
      const pressed = within(bar).getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true').map((button) => button.getAttribute('aria-label'));
      await expect(pressed).toEqual(seed.pressed);
    }
  },
});

const meta: Meta<typeof App> = { title: 'Interactions/Format Tools Worst Case', component: App, parameters: { layout: 'fullscreen' } };
export default meta;

const longNote = Array.from({ length: 40 }, (_, index) => index % 5 === 0 ? `## ${index / 5 + 1}주차 회의` : `- [ ] 북서부 지사 분기 실적 정리 항목 ${index}`).join('\n');
const url = 'https://docs.northwind-industries-holdings.example.com/meetings/2026/q4/weekly-sync-notes?team=platform&owner=bartholomew.fitzgerald';

/** 기본: 평범한 메모에서 한 단어 선택. 나머지 시드와 비교하는 기준. */
export const Baseline = story({ text: '장보기 목록\n- [ ] 우유\n- [ ] 달걀', select: '우유' });
/** 최소 창(360×320)의 맨 윗줄 첫 단어: 도구 모음이 위로 갈 자리가 없다. */
export const FirstLineMinWindow = story({ text: '회의 메모\n첫 줄 바로 아래 내용', select: '회의', size: [windowKinds.note.minWidth, windowKinds.note.minHeight] });
/** 최소 창 오른쪽 끝, 띄어쓰기 없는 긴 주소의 끝부분 선택. */
export const RightEdgeUnbrokenUrl = story({ text: `참고 문서\n${url}`, select: 'owner=bartholomew.fitzgerald', size: [windowKinds.note.minWidth, windowKinds.note.minHeight] });
/** 긴 메모에서 여러 줄을 한 번에 고름: 도구 모음은 끝낸 자리 옆에 붙고, 제목 줄이 섞여 줄 서식은 눌리지 않는다. */
export const MultiLineSelection = story({ text: longNote, select: [3, 18] });
/** 문서 전체 선택(Ctrl+A): 끝낸 자리가 화면 밖이라 보이는 시작점 쪽에 붙어야 한다. */
export const SelectionStartScrolledAway = story({ text: longNote, select: [1, 40], view: 'top' });
/** 굵게·기울임·취소선·밑줄이 한 글자에 모두 걸린 경우: 모든 버튼이 눌려 보여야 한다. */
export const EveryMarkNested = story({ text: '결론: ***~~<u>예산 동결</u>~~*** 확정', select: '예산 동결' });
/** 인라인 코드 안 선택: 서식 기호를 넣으면 코드 글자가 바뀌므로 도구 모음이 뜨지 않는다. */
export const InsideInlineCode = story({ text: '실행: `npm run build -- --mode production` 확인', select: 'run build', toolbar: false });
/** 다크 테마 + 진한 메모 색에서 눌림 표시와 하단 줄 서식 대비. */
export const DarkPurpleChecklist = story({ text: '할 일\n- [ ] 보고서 초안 검토 요청', select: '보고서', color: 'purple', theme: 'dark' });
/** 저장 실패: 긴 오류 문구와 하단 줄 서식이 한 줄에 겹친다. */
export const SaveFailureLongMessage = story({ text: '- [ ] 저장 실패 상태 확인', failSave: true, size: [windowKinds.note.minWidth, windowKinds.note.minHeight] });

const nested = [
  '## 출시 점검 **필수**',
  '- 상위 항목 `v2.4.1` 확인',
  '  - [ ] 하위 체크 [배포 문서](https://docs.example.com/release)',
  '    1. 손자 번호 ~~보류~~ 재개',
  '> - 인용 안 목록 *강조*',
  '> > 이중 인용 <u>밑줄</u>',
  '```sh',
  'npm run build -- --mode production',
  '```',
  '마지막 문단',
].join('\n');
/** 여러 깊이 목록·인용·코드 블록이 섞인 메모에서 위아래를 가로질러 고름: 코드 줄은 건너뛰고 나머지 줄에 건다. */
export const NestedMixedMarkdown = story({ text: nested, select: [2, 10] });
/** 하위 체크 항목 한 줄: 들여쓰기 뒤 표식을 읽어 하단 체크가 눌려 있어야 한다. */
export const NestedChecklistLine = story({ text: nested, select: '하위 체크', pressed: ['체크 목록'] });
/** 코드 블록 안 선택: 도구 모음이 뜨지 않는다. */
export const InsideFencedCode = story({ text: nested, select: 'run build', toolbar: false });
