import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';

let server: ViteDevServer;
let browser: Browser;
let page: Page;
beforeAll(async () => {
  server = await createServer({ server: { port: 0, strictPort: false }, cacheDir: path.join(tmpdir(), 'memoivy-typing-vite') });
  await server.listen();
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ locale: 'ko-KR' });
});
afterAll(async () => { await browser?.close(); await server?.close(); });

// 화면 반영 직후, 미뤄 둔 효과가 돌기 전에 다음 글자가 들어오는 순간을 레이아웃 효과로 고정한다.
beforeEach(async () => {
  await page.goto(server.resolvedUrls?.local[0] ?? '');
  await page.evaluate(async () => {
    const load = new Function('path', 'return import(path)');
    const React = (await load('/@id/react')).default;
    const { createRoot } = (await load('/@id/react-dom/client')).default;
    const { MarkdownSurface } = await load('/shared/markdown/surface/MarkdownSurface.tsx');
    const { useNoteDraft } = await load('/features/editor/useNoteDraft.ts');
    document.body.innerHTML = '<div id="fixture"></div>';
    const noop = () => {};
    const assets = {};
    const bridge = { onFlush: () => noop };
    // biome-ignore lint/correctness/noComponentHookFactories: 브라우저 안에서 받은 React로만 만들 수 있고 테스트마다 한 번만 만든다
    function Fixture() {
      const [snapshot, setSnapshot] = React.useState({ revision: 1, note: { id: 'a', text: '' } });
      const store = { snapshot, bridge, saveText: async (note: object, text: string) => {
        const next = { revision: snapshot.revision + 1, note: { ...note, text } };
        setSnapshot(next);
        return { snapshot: next };
      } };
      const draft = useNoteDraft(store, snapshot.note);
      const view = React.useRef(null);
      const type = (text: string) => view.current.dispatch({ changes: { from: view.current.state.doc.length, insert: text } });
      React.useLayoutEffect(() => { if (document.body.dataset.typeAfter === draft.draft) { delete document.body.dataset.typeAfter; type('다음'); } }, [draft.draft]);
      React.useLayoutEffect(() => { if (!draft.dirty && document.body.dataset.typeAfterSave) { delete document.body.dataset.typeAfterSave; queueMicrotask(() => type('다음')); } }, [draft.dirty]);
      document.body.dataset.draft = draft.draft;
      return React.createElement(MarkdownSurface, {
        value: draft.draft, onChange: draft.change, raw: false, assetUrls: assets,
        onReady: (editor: unknown) => { view.current = editor; }, onComposing: noop, onExternal: noop, onViewImage: noop,
      });
    }
    createRoot(document.getElementById('fixture')).render(React.createElement(Fixture));
  });
  await page.locator('.cm-content').click();
});

// 미뤄 둔 효과까지 모두 돈 뒤의 화면 글자와 저장할 초안. 도중 값을 보면 곧 지워질 글자도 통과한다.
const settled = () => page.evaluate(async () => {
  for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
  return { shown: document.querySelector('.cm-content')?.textContent, draft: document.body.dataset.draft };
});
const pending = (key: string) => page.evaluate((name) => document.body.dataset[name], key);

test('앞 글자를 화면에 반영하는 사이 이어 친 글자를 지우지 않는다', async () => {
  await page.evaluate(() => { document.body.dataset.typeAfter = '처음'; });
  await page.keyboard.insertText('처음');
  await expect.poll(() => pending('typeAfter')).toBeUndefined();
  expect(await settled()).toEqual({ shown: '처음다음', draft: '처음다음' });
});

test('저장 완료를 반영하는 사이 이어 친 글자를 저장된 본문으로 되돌리지 않는다', async () => {
  await page.keyboard.insertText('처음');
  await page.evaluate(() => { document.body.dataset.typeAfterSave = 'yes'; });
  await expect.poll(() => pending('typeAfterSave')).toBeUndefined();
  expect(await settled()).toEqual({ shown: '처음다음', draft: '처음다음' });
});
