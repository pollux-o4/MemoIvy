'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createWindowManager } = require('./window_manager.cjs');
const { windowFrame, SHADOW_INSET } = require('./window_chrome.cjs');
const windowKinds = require('./window_kinds.json');

function createHarness(frame = windowFrame(process.platform), { layout } = {}) {
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.maximized = false;
      this.fullScreen = false;
      this.alwaysOnTop = Boolean(options.alwaysOnTop);
      this.alwaysOnTopLevel = null;
      this.normalBounds = { x: options.x ?? 10, y: options.y ?? 20, width: options.width ?? 300, height: options.height ?? 200 };
      this.sent = [];
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
      this.webContents.isDestroyed = () => false;
      this.webContents.send = (channel, payload) => this.sent.push([channel, payload]);
    }
    isDestroyed() { return false; }
    isMaximized() { return this.maximized; }
    isFullScreen() { return this.fullScreen; }
    isAlwaysOnTop() { return this.alwaysOnTop; }
    getNormalBounds() { return { ...this.normalBounds }; }
    setAlwaysOnTop(flag, level) { this.alwaysOnTop = Boolean(flag); this.alwaysOnTopLevel = level; }
    loadURL() { return Promise.resolve(); }
    show() { this.shown = true; }
    setBackgroundColor(color) { this.backgroundColors = [...(this.backgroundColors ?? []), color]; }
  }
  return createWindowManager({
    BrowserWindow: FakeWindow,
    nativeTheme: { shouldUseDarkColors: false },
    windowKinds,
    windowFrame: frame,
    preloadPath: 'preload.cjs',
    isPackaged: true,
    rendererTarget: (kind, id) => `file:///index.html?window=${kind}${id ? `&id=${id}` : ''}`,
    isApprovedFrame: () => true,
    flushEngine: async () => {},
    openExternal: () => {},
    layout,
  });
}

const NOTE_ID = '49fcbca1-94f1-48bb-8f1d-8a2261d50bb4';
const LINUX = windowFrame('linux');
const OPAQUE_PLATFORMS = ['win32', 'darwin'];

test('Linux keeps transparent rounded windows; Windows and macOS use opaque snappable windows', () => {
  assert.equal(LINUX.rounded, true);
  assert.equal(LINUX.options(windowKinds.note).transparent, true);
  for (const platform of OPAQUE_PLATFORMS) {
    const frame = windowFrame(platform);
    assert.equal(frame.rounded, false, platform);
    assert.equal(frame.options(windowKinds.note).transparent, false, platform);
    assert.notEqual(frame.options(windowKinds.note, true).backgroundColor, frame.options(windowKinds.note, false).backgroundColor, platform);
  }
});

test('every window kind takes its frame options from the injected frame and disables spellcheck', () => {
  for (const frame of [LINUX, windowFrame('win32')]) {
    const manager = createHarness(frame);
    for (const kind of Object.keys(windowKinds)) {
      const win = manager.createWindow(kind, kind === 'note' ? NOTE_ID : undefined);
      const expected = frame.options(windowKinds[kind], false);
      for (const key of Object.keys(expected)) assert.equal(win.options[key], expected[key], `${kind}.${key}`);
      assert.equal(win.options.webPreferences.spellcheck, false, kind);
    }
  }
});

test('transparent frame grows by the shadow inset that app.css paints in; opaque frame keeps the content size', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'frontend', 'app', 'app.css'), 'utf8');
  assert.match(css, new RegExp(`--memoivy-frame-inset: ${SHADOW_INSET}px;`));
  const size = windowKinds.note;
  const pad = 2 * SHADOW_INSET;
  const { width, height, minWidth, minHeight } = LINUX.options(size);
  assert.deepEqual({ width, height, minWidth, minHeight }, { width: size.width + pad, height: size.height + pad, minWidth: size.minWidth + pad, minHeight: size.minHeight + pad });
  const opaque = windowFrame('win32').options(size);
  assert.deepEqual({ width: opaque.width, height: opaque.height, minWidth: opaque.minWidth, minHeight: opaque.minHeight }, size);
});

test('only the transparent frame reapplies its background after showing', () => {
  for (const [frame, expected] of [[LINUX, ['#00000000']], [windowFrame('win32'), []]]) {
    const win = createHarness(frame).createWindow('settings');
    win.emit('ready-to-show');
    assert.equal(win.shown, true);
    assert.deepEqual(win.backgroundColors ?? [], expected);
  }
});

test('main process pushes maximize and fullscreen changes as the window state', () => {
  const manager = createHarness();
  const win = manager.createWindow('canvas');
  win.maximized = true; win.emit('maximize');
  win.maximized = false; win.emit('unmaximize');
  win.fullScreen = true; win.emit('enter-full-screen');
  assert.ok(win.sent.every(([, state]) => state.rounded === windowFrame(process.platform).rounded));
  assert.deepEqual(win.sent.map(([channel, state]) => [channel, state.maximized]), [
    ['memoivy:window-state', true], ['memoivy:window-state', false], ['memoivy:window-state', true],
  ]);
});

test('toggleAlwaysOnTop switches floating pin state and broadcasts window state', async () => {
  const manager = createHarness();
  const win = manager.createWindow('note', NOTE_ID);
  assert.equal(manager.windowState(win).alwaysOnTop, false);
  assert.equal(await manager.toggleAlwaysOnTop(win), true);
  assert.equal(win.alwaysOnTopLevel, 'floating');
  assert.equal(await manager.toggleAlwaysOnTop(win), false);
  assert.deepEqual(win.sent.map(([channel, state]) => [channel, state.alwaysOnTop]), [
    ['memoivy:window-state', true],
    ['memoivy:window-state', false],
  ]);
});

test('Given 메모 창이 있을 때 When 고정을 켜고 끄면 Then layout.changed가 같은 bounds와 바뀐 pinned로 불린다', () => {
  const changes = [];
  const layout = { get: () => undefined, changed: (key, value) => changes.push([key, value]), closed: () => {} };
  const manager = createHarness(windowFrame(process.platform), { layout });
  const win = manager.createWindow('note', NOTE_ID);
  const expectedBounds = win.getNormalBounds();

  manager.toggleAlwaysOnTop(win);
  manager.toggleAlwaysOnTop(win);

  assert.deepEqual(changes, [
    [`note:${NOTE_ID}`, { bounds: expectedBounds, pinned: true }],
    [`note:${NOTE_ID}`, { bounds: expectedBounds, pinned: false }],
  ]);
});

test('Given 기억한 배치가 있을 때 When 메모 창을 만들면 Then 그 자리·크기·고정으로 창을 만든다', () => {
  const saved = { bounds: { x: 150, y: 250, width: 640, height: 480 }, pinned: true };
  const layout = { get: (key) => (key === `note:${NOTE_ID}` ? saved : undefined), changed: () => {}, closed: () => {} };
  const manager = createHarness(windowFrame(process.platform), { layout });
  const win = manager.createWindow('note', NOTE_ID);

  assert.equal(win.options.x, 150);
  assert.equal(win.options.y, 250);
  assert.equal(win.options.width, 640);
  assert.equal(win.options.height, 480);
  assert.equal(win.options.alwaysOnTop, true);
});
