import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { EditorView } from '@codemirror/view';
import { App } from './App';
import markdownImage from '../../fixtures/attachments/dc76b5742600dc4aa297c35649b08ed26ee3b9f7972166b061752681cb134eb8.png?inline';
import windowKinds from '../../desktop/window_kinds.json';
import { createMockBridge, fixtureNoteIds } from '../shared/mock_bridge';
import type { DesktopBridge, Note, Snapshot } from '../shared/engine_contract';

const assetImage = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const assetUnused = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const makeSnapshot = (): Snapshot => {
  const now = Math.floor(Date.now() / 1000);
  const note: Note = {
    id: '00000000-0000-4000-8000-000000000006',
    text: `# 이미지 참고\n시안에 사용한 이미지입니다.\n\n![미리보기|260](asset:${assetImage})`,
    color: 'purple', modified: now - 900, canvas: { position: [810, 470], next: [], done: false, parent: null },
  };
  return {
    notes: [note],
    assets: [
      { id: assetImage, name: 'reference.png', mime: 'image/png', bytes: 14820, usedBy: [note.id], added: now - 86400 },
      { id: assetUnused, name: 'moodboard.png', mime: 'image/png', bytes: 26904, usedBy: [], added: now - 172800, lastNote: fixtureNoteIds.ideas, unusedSince: now - 86400 },
    ],
    revision: 4, savedRevision: 4, preferences: { expandedProjects: [fixtureNoteIds.project], expandedNotes: [], navigation: {}, autoPrune: false },
  };
};

function storyBridge(snapshot?: Snapshot): DesktopBridge {
  const bridge = createMockBridge(snapshot);
  return {
    ...bridge,
    async openExternal(url) {
      const target = URL.parse(url);
      if (!target || !['https:', 'http:', 'mailto:'].includes(target.protocol) || target.username || target.password) return;
      window.open(target.href, '_blank', 'noopener,noreferrer');
    },
    request(op, params) {
      if (op === 'readAsset' && params?.id === markdownImageId) {
        return Promise.resolve({ data: markdownImage.split(',')[1], mime: 'image/png' });
      }
      return bridge.request(op, params);
    },
  };
}
function previewApp(screen: 'library' | 'note' | 'canvas' | 'files' | 'settings', id?: string, snapshot?: Snapshot, customSize?: [number | string, number]) {
  const kind = windowKinds[screen];
  const size = customSize ?? [kind.width, kind.height];
  return <div className="theme-light" style={{ width: size[0], height: size[1], margin: '0 auto', background: 'var(--memoivy-bg)' }}><App bridge={storyBridge(snapshot)} preview={false} initialScreen={screen} initialId={id}/></div>;
}

const meta: Meta<typeof App> = { title: 'Screens/Window States', component: App, parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj<typeof App>;

export const Library: Story = { render: () => previewApp('library') };
export const Editor: Story = { render: () => previewApp('note', fixtureNoteIds.project) };
export const EditorPinned: Story = {
  render: () => previewApp('note', fixtureNoteIds.project),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: '더보기' }));
    const pinItem = await canvas.findByRole('menuitemcheckbox', { name: '항상 위에 고정' });
    expect(pinItem).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(pinItem);
    await waitFor(() => {
      expect(canvasElement.querySelector('.editor-screen')).toHaveClass('is-pinned');
    });
    await userEvent.click(canvas.getByRole('button', { name: '더보기' }));
    expect(await canvas.findByRole('menuitemcheckbox', { name: '항상 위에 고정' })).toHaveAttribute('aria-checked', 'true');
  },
};
const formatNoteId = '00000000-0000-4000-8000-000000000008';
const formatSnapshot = (): Snapshot => ({
  notes: [{ id: formatNoteId, text: '장보기 목록\n- [ ] 우유\n- [ ] 달걀', color: 'yellow', modified: 1794583991, canvas: { position: [0, 0], next: [], done: false, parent: null } }],
  assets: [], revision: 1, savedRevision: 1, preferences: { expandedProjects: [], expandedNotes: [], navigation: {}, autoPrune: false },
});
/** 이슈 #17: 글자를 고르면 선택 위에 글자 서식이 뜨고, 줄 서식은 하단 상태 줄에서 커서 줄에 건다. */
export const EditorFormatTools: Story = {
  render: () => previewApp('note', formatNoteId, formatSnapshot()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lineBar = await canvas.findByRole('toolbar', { name: '줄 서식' });
    // 줄 서식 막대가 편집기보다 먼저 그려질 수 있으므로 편집기가 붙을 때까지 기다린다.
    const content = await waitFor(() => {
      const surface = canvasElement.querySelector<HTMLElement>('.cm-content');
      if (!surface) throw new Error('편집기가 아직 붙지 않았습니다.');
      return surface;
    });
    const view = EditorView.findFromDOM(content) as EditorView;
    // 커서가 끝 줄(체크 목록)에 있으면 하단의 체크 목록이 눌려 보인다.
    await waitFor(() => expect(within(lineBar).getByRole('button', { name: '체크 목록' })).toHaveAttribute('aria-pressed', 'true'));
    view.dispatch({ selection: { anchor: 0, head: 3 } });
    const selectionBar = await canvas.findByRole('toolbar', { name: '글자 서식' });
    await userEvent.click(within(selectionBar).getByRole('button', { name: '굵게' }));
    await expect(view.state.doc.line(1).text).toBe('**장보기** 목록');
    await waitFor(() => expect(within(canvas.getByRole('toolbar', { name: '글자 서식' })).getByRole('button', { name: '굵게' })).toHaveAttribute('aria-pressed', 'true'));
    await expect(document.activeElement).toBe(content);
  },
};
export const Canvas: Story = { render: () => previewApp('canvas') };
export const Files: Story = { render: () => previewApp('files', undefined, makeSnapshot()) };
export const Settings: Story = { render: () => previewApp('settings') };
const markdownNoteId = '00000000-0000-4000-8000-000000000007';
const markdownImageId = 'dc76b5742600dc4aa297c35649b08ed26ee3b9f7972166b061752681cb134eb8';
const markdownSnapshot = (): Snapshot => ({
  notes: [{
    id: markdownNoteId, color: 'blue', modified: 1794583991, canvas: { position: [80, 80], next: [], done: false, parent: null },
    text: [
      '마크다운 모음',
      '# 큰 제목',
      '## 작은 제목',
      '### 셋째 단계',
      '본문 · **굵게** · *기울임* · ~~취소선~~ · <u>밑줄</u>',
      '가나다 · `가나다` · `console.log()`',
      '[링크](https://example.com)',
      '[네이버](naver.com)',
      '',
      '- 글머리 항목',
      '  - 중첩 항목',
      '',
      '1. 번호 항목',
      '2. 두 번째 항목',
      '',
      '- [ ] 할 일',
      '- [/] 진행 중',
      '- [x] 끝난 일',
      '',
      '> 인용문',
      '',
      '```js',
      'const greeting = "가나다";',
      'console.log(greeting);',
      '```',
      '',
      `![첨부 이미지|160](asset:${markdownImageId})`,
    ].join('\n'),
  }],
  assets: [{ id: markdownImageId, name: 'reference.png', mime: 'image/png', bytes: 711, usedBy: [markdownNoteId], added: 1794583991 }],
  revision: 1, savedRevision: 1, preferences: {},
});
const canvasProjectsSnapshot = (): Snapshot => {
  const now = Math.floor(Date.now() / 1000);
  const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
  const node = (position: [number, number] | null, parent: string | null, project = false) => ({ position, next: [], done: false, parent, project });
  const colors = ['blue', 'green', 'pink', 'purple', 'yellow'];
  const children = (parent: string, count: number, offset: number): Note[] => Array.from({ length: count }, (_, i) => ({ id: id(offset + i), text: `# 하위 메모 ${i + 1}`, color: colors[i % colors.length], modified: now - i * 600, canvas: node(null, parent) }));
  return {
    notes: [
      { id: id(1), text: '# 많은 프로젝트', color: 'yellow', modified: now, canvas: node([80, 240], null, true) },
      { id: id(2), text: '# 작은 프로젝트\n안녕하세요\n- [ ] 위 할 일\n  - [ ] 상세 할 일\n  - [ ] 또 다른 할 일', color: 'green', modified: now, canvas: node([420, 240], null, true) },
      { id: id(3), text: '# 새 프로젝트', color: 'blue', modified: now, canvas: node([760, 240], null, true) },
      ...children(id(1), 5, 10), ...children(id(2), 2, 20),
    ],
    assets: [], revision: 1, savedRevision: 1, preferences: {},
  };
};
export const CanvasProjects: Story = { render: () => previewApp('canvas', undefined, canvasProjectsSnapshot(), [1100, 640]) };
/** 가지 두 개(위: 기획 → 시안·조사, 아래: 서로 이어진 한 쌍). 카드를 고르면 그 가지만 또렷해진다. */
const canvasBranchesSnapshot = (linkStyle = 'curve'): Snapshot => {
  const now = Math.floor(Date.now() / 1000);
  const id = (n: number) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
  const card = (n: number, title: string, color: string, position: [number, number], next: number[]): Note => ({ id: id(n), text: `# ${title}`, color, modified: now - n * 60, canvas: { position, next: next.map(id), done: false, parent: null } });
  return {
    notes: [
      card(1, '여름 캠페인 기획', 'yellow', [80, 220], [2, 3]),
      card(2, '시안 세 가지', 'blue', [420, 80], [4]),
      card(3, '경쟁사 조사', 'green', [420, 360], []),
      card(4, '최종 시안 고르기', 'purple', [760, 80], []),
      card(5, '주간 회고', 'pink', [760, 420], [6]),
      card(6, '다음 주 계획', 'yellow', [760, 640], [5]),
    ],
    assets: [], revision: 1, savedRevision: 1, preferences: { canvasLinkStyle: linkStyle },
  };
};
/**
 * 마인드맵 가지: 뿌리 하나에서 세 가지(한 변에서 세 선), 그중 하나는 하위 맵 프로젝트.
 * 프로젝트 안에는 따로 이어진 가지가 있어 화면 단계마다 가지 개요가 다르게 보인다.
 */
const canvasMindmapSnapshot = (): Snapshot => {
  const now = Math.floor(Date.now() / 1000);
  const id = (n: number) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
  const card = (n: number, title: string, color: string, position: [number, number], next: number[], parent: number | null = null, project = false): Note =>
    ({ id: id(n), text: `# ${title}`, color, modified: now - n * 60, canvas: { position, next: next.map(id), done: false, parent: parent === null ? null : id(parent), project } });
  return {
    notes: [
      card(1, '앱 출시 준비', 'yellow', [80, 300], [2, 3, 4]),
      card(2, '스토어 문구', 'blue', [440, 80], []),
      card(3, '베타 테스트', 'green', [440, 300], [], null, true),
      card(4, '출시 공지', 'pink', [440, 520], []),
      card(11, '테스터 모집', 'purple', [80, 120], [12, 13], 3),
      card(12, '설문 만들기', 'blue', [440, 40], [], 3),
      card(13, '버그 정리', 'yellow', [440, 240], [], 3),
    ],
    assets: [], revision: 1, savedRevision: 1, preferences: {},
  };
};
/** 성능 측정용 큰 캔버스: 카드 200개(20×10 격자), 간선 400개(오른쪽·아래 이웃). */
const canvasLargeSnapshot = (): Snapshot => {
  const now = Math.floor(Date.now() / 1000);
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const cols = 20; const colors = ['yellow', 'blue', 'green', 'purple', 'pink'];
  const notes: Note[] = Array.from({ length: 200 }, (_, n) => {
    const col = n % cols; const row = Math.floor(n / cols);
    const next = [col < cols - 1 ? n + 1 : (n + cols * 2) % 200, row < 9 ? n + cols : (n + 7) % 200].map(id);
    const preview = n < 6 ? '\n- [ ] 검토\n- [ ] 초안\n- [x] 준비\n- [ ] 회신\n- [ ] 완료 확인' : '';
    return { id: id(n), text: `# 카드 ${n + 1}${preview}`, color: colors[n % colors.length], modified: now - n, canvas: { position: [80 + col * 340, 80 + row * 220], next, done: false, parent: null } };
  });
  return { notes, assets: [], revision: 1, savedRevision: 1, preferences: {} };
};
export const CanvasLarge: Story = { render: () => previewApp('canvas', undefined, canvasLargeSnapshot(), [1400, 900]) };
export const CanvasBranches: Story = { render: () => previewApp('canvas', undefined, canvasBranchesSnapshot(), [1100, 900]) };
export const CanvasBranchesOrthogonal: Story = { render: () => previewApp('canvas', undefined, canvasBranchesSnapshot('orthogonal'), [1100, 900]) };
export const CanvasMindmap: Story = { render: () => previewApp('canvas', undefined, canvasMindmapSnapshot(), [1100, 900]) };
export const CanvasBranchesStraight: Story = { render: () => previewApp('canvas', undefined, canvasBranchesSnapshot('straight'), [1100, 900]) };
export const MarkdownHeadings: Story = { name: 'Markdown / Editor', render: () => previewApp('note', markdownNoteId, markdownSnapshot(), ['min(100%, 400px)', 740]) };
export const MarkdownLibrary: Story = { name: 'Markdown / Library', render: () => previewApp('library', undefined, markdownSnapshot(), ['min(100%, 440px)', 740]) };
export const MarkdownCanvas: Story = { name: 'Markdown / Canvas', render: () => previewApp('canvas', undefined, markdownSnapshot(), ['min(100%, 800px)', 740]) };
export const EmptyLibrary: Story = { render: () => previewApp('library', undefined, { notes: [], assets: [], revision: 0, savedRevision: 0, preferences: {} }) };
/** 엔진이 늦은 시작(PERF-003): 창 틀과 자리 표시가 먼저 보이고, 데이터가 오면 같은 자리에 들어온다. */
let deliverSnapshot = () => {};
export const LibraryOpeningLate: Story = {
  render: () => {
    const snapshot = makeSnapshot();
    // 프로젝트가 있으면 보기 전환이 붙어 위쪽 줄이 커진다. 자리 표시는 이 높이를 잡는다.
    snapshot.notes = snapshot.notes.map((note) => ({ ...note, canvas: { ...note.canvas, project: true } }));
    const mock = storyBridge(snapshot);
    const arrived = new Promise<void>((resolve) => { deliverSnapshot = resolve; });
    const bridge: DesktopBridge = { ...mock, async request(op, params) { await arrived; return mock.request(op, params); } };
    return <div className="theme-light" style={{ width: windowKinds.library.width, height: windowKinds.library.height, margin: '0 auto' }}><App bridge={bridge} preview={false} initialScreen="library"/></div>;
  },
  play: async ({ canvasElement }) => {
    const placeOf = (selector: string) => {
      const { x, y } = (canvasElement.querySelector(selector) as HTMLElement).getBoundingClientRect();
      return `${selector} ${x},${y}`;
    };
    const parts = ['.window-controls', '.window-title', '.search-field', '.note-list > *'];
    await expect(within(canvasElement).getByRole('status', { name: '메모를 불러오는 중' })).toBeVisible();
    await expect(within(canvasElement).getByRole('button', { name: '창 닫기' })).toBeEnabled();
    const held = parts.map(placeOf);
    deliverSnapshot();
    await within(canvasElement).findByRole('textbox', { name: '메모 검색' });
    await expect(parts.map(placeOf).join(' · ')).toBe(held.join(' · '));
  },
};
/** 엔진이 뜨지 않은 시작(SAVE-002): 기다림 표시를 멈추고 오류와 다시 확인을 보인다. */
export const LibraryOpeningFailed: Story = {
  render: () => {
    const bridge: DesktopBridge = { ...storyBridge(), request: async () => { throw new Error('저장소를 열지 못했습니다.'); } };
    return <div className="theme-light" style={{ width: windowKinds.library.width, height: windowKinds.library.height, margin: '0 auto' }}><App bridge={bridge} preview={false} initialScreen="library"/></div>;
  },
  play: async ({ canvasElement }) => {
    const alert = await within(canvasElement).findByRole('alert');
    await expect(within(alert).getByRole('button', { name: '다시 확인' })).toBeVisible();
    await expect(within(canvasElement).queryByRole('status')).toBeNull();
  },
};
export const NarrowWindow: Story = {
  render: () => previewApp('library', undefined, undefined, [360, 600]),
};
/** 저장 실패·충돌 상태: 본문을 한 글자 입력해 자동저장이 실패한 화면을 보인다. */
function failingEditor(fail: (mock: DesktopBridge) => Promise<never>) {
  const mock = storyBridge();
  const bridge: DesktopBridge = { ...mock, async request(op, params) { return op === 'update' ? fail(mock) : mock.request(op, params); } };
  return <div className="theme-light" style={{ width: 380, height: 420, margin: '0 auto' }}><App bridge={bridge} preview={false} initialScreen="note" initialId={fixtureNoteIds.ideas}/></div>;
}
const typeIntoEditor = async (canvasElement: HTMLElement) => {
  const content = await waitFor(() => { const node = canvasElement.querySelector<HTMLElement>('.cm-content'); if (!node) throw new Error('편집기 없음'); return node; });
  await userEvent.click(content);
  await userEvent.keyboard('!');
};
export const SaveFailure: Story = {
  render: () => failingEditor(async () => { throw Object.assign(new Error('저장 공간에 접근할 수 없습니다.'), { code: 'IO' }); }),
  play: async ({ canvasElement }) => {
    await typeIntoEditor(canvasElement);
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: '다시 시도' })).toBeVisible(), { timeout: 3000 });
  },
};
/** 다른 창이 본문을 바꾼 진짜 충돌: 재기준하지 않고 덮어쓰기·최신 버전 선택을 보인다. */
export const SaveConflict: Story = {
  render: () => failingEditor(async (mock) => {
    const { snapshot } = await mock.request('snapshot');
    if (snapshot) snapshot.notes = snapshot.notes.map((note) => note.id === fixtureNoteIds.ideas ? { ...note, text: `${note.text}\n다른 창에서 고친 줄` } : note);
    throw Object.assign(new Error('This note changed in another window.'), { code: 'CONFLICT', snapshot });
  }),
  play: async ({ canvasElement }) => {
    await typeIntoEditor(canvasElement);
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: '여기 쓴 내용 남기기' })).toBeVisible(), { timeout: 3000 });
  },
};
