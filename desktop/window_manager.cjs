'use strict';

const { randomUUID } = require('node:crypto');
const { isExpanded } = require('./window_expansion.cjs');
const { homeToReplace, shouldShowLibrary, windowKey } = require('./window_policy.cjs');
const { RENDERER_FLUSH_TIMEOUT_MS } = require('./timeouts.cjs');

// 창 고정(항상 위) 수준. 'floating'은 Windows·X11에서 일반 앱 창 위에 남는다.
const PIN_LEVEL = 'floating';

/** 같은 프로세스에서 고정을 켜고 끄는 기본 고정 전략. */
const inProcessPinning = Object.freeze({
  toggle(win) {
    const next = !win.isAlwaysOnTop();
    win.setAlwaysOnTop(next, PIN_LEVEL);
    return next;
  },
});

/**
 * 다중 BrowserWindow 생명주기·홈 자리 교체·초안 저장(flush) 조율을 맡는 Mediator.
 * 창 목록(windowByKey)은 이 프로세스가 아는 모든 창의 SSoT다. 다른 프로세스에 뜬 창은 같은 모양의 원격 창 Adapter로 등록한다.
 * - pinning: 고정 전략(Strategy). 기본은 같은 프로세스, Wayland에서는 고정 창 호스트로 옮긴다.
 * - homes: 홈 자리 교체·목록 복귀 결정을 맡길 곳. 고정 창 호스트는 주 프로세스에 위임한다.
 * - peers: 이벤트 방송·종료 저장을 함께 받을 다른 프로세스(Observer).
 */
function createWindowManager({
  BrowserWindow,
  nativeTheme,
  windowKinds,
  windowFrame,
  preloadPath,
  isPackaged,
  rendererTarget,
  isApprovedFrame,
  flushEngine,
  openExternal,
  getSnapshot = () => undefined,
  closeTimeoutMs = RENDERER_FLUSH_TIMEOUT_MS,
  pinning = inProcessPinning,
  homes,
  peers = { broadcast: () => {}, flushAll: async () => {} },
}) {
  const windows = new Set();
  const windowByKey = new Map();
  const pendingFlushAcks = new Map();
  const closing = new WeakMap();
  const permittedClose = new WeakSet();
  const approvedContents = new Set();
  let isQuitting = false;
  let quitApproved = false;

  function broadcast(event) {
    for (const win of windows) {
      if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('memoivy:event', event);
    }
    peers.broadcast(event);
  }

  function broadcastError(code, message) {
    // 운영 오류의 단일 출구: 화면 알림과 함께 프로세스 로그에도 남겨 e2e·사용자 보고에서 원인을 볼 수 있게 한다.
    console.error(`[MemoIvy ${code}] ${message}`);
    broadcast({ version: 1, event: 'error', error: { code, message, snapshot: getSnapshot() } });
  }

  function assertSender(event) {
    const wc = event.sender;
    if (!approvedContents.has(wc) || wc.isDestroyed() || !isApprovedFrame(event.senderFrame?.url || '')) {
      const error = new Error('Untrusted IPC sender');
      error.code = 'INVALID_SENDER';
      throw error;
    }
    return BrowserWindow.fromWebContents(wc);
  }

  async function flushRenderer(win) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) throw new Error('Window was destroyed during flush');
    const token = randomUUID();
    const ack = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingFlushAcks.delete(token);
        reject(new Error('Renderer save timed out'));
      }, closeTimeoutMs);
      pendingFlushAcks.set(token, {
        wc: win.webContents,
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject,
      });
    });
    win.webContents.send('memoivy:flush', token);
    const response = await ack;
    if (!response.ok) throw new Error(response.message || 'Renderer could not save its draft');
  }

  function ackFlush(sender, token, response) {
    const pending = pendingFlushAcks.get(token);
    if (!pending || pending.wc !== sender) return false;
    pendingFlushAcks.delete(token);
    if (!response || typeof response.ok !== 'boolean' || (response.message !== undefined && (typeof response.message !== 'string' || response.message.length > 1000))) {
      pending.reject(new Error('Invalid renderer flush acknowledgement'));
      return false;
    }
    pending.resolve(response);
    return true;
  }

  async function flushWindow(win) {
    await flushRenderer(win);
    await flushEngine();
  }

  // 닫히는 창의 키와 나머지 보이는 창의 키를 한 번에 수집한다.
  function closeContext(win) {
    let closingKey;
    const visibleKeys = [];
    for (const [key, other] of windowByKey) {
      if (other === win) closingKey = key;
      else if (!other.isDestroyed() && other.isVisible()) visibleKeys.push(key);
    }
    return { closingKey, visibleKeys };
  }

  function replaceOtherHome(key) {
    if (homes) { homes.opened(key); return; }
    const otherKey = homeToReplace(key, windowByKey.keys());
    if (otherKey !== null) void requestWindowClose(windowByKey.get(otherKey), { replaced: true });
  }

  function showLibrary() {
    const library = windowByKey.get('library');
    if (library && !library.isDestroyed()) {
      library.show();
      library.focus();
      return;
    }
    createWindow('library');
  }

  async function requestWindowClose(win, { hide = false, replaced = false } = {}) {
    if (!win || win.isDestroyed()) return;
    if (win.isRemote) { await win.requestClose({ replaced }); return; }
    const pending = closing.get(win);
    if (pending) {
      if (replaced) pending.replaced = true;
      return;
    }
    const intent = { replaced };
    closing.set(win, intent);
    try {
      await flushWindow(win);
      if (!win.isDestroyed()) {
        if (hide && !intent.replaced) win.hide();
        else {
          const { closingKey, visibleKeys } = closeContext(win);
          if (!intent.replaced && closingKey !== undefined) afterUserClose(closingKey, visibleKeys);
          permittedClose.add(win);
          win.close();
        }
      }
    } catch (error) {
      broadcastError('CLOSE_FLUSH_FAILED', error.message);
    } finally {
      closing.delete(win);
    }
  }

  /** 렌더러 창 장식이 따르는 상태(DesktopBridge.onWindowState). */
  function windowState(win) {
    return {
      maximized: isExpanded(win),
      rounded: windowFrame.rounded,
      alwaysOnTop: typeof win.isAlwaysOnTop === 'function' ? win.isAlwaysOnTop() : false,
    };
  }

  function emitWindowState(win, overrides = {}) {
    if (win && !win.isRemote && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('memoivy:window-state', { ...windowState(win), ...overrides });
    }
  }

  /** 사용자가 닫은 창 뒤에 목록을 다시 띄울지 정한다. 고정 창 호스트는 창 전체를 아는 주 프로세스에 맡긴다. */
  function afterUserClose(closingKey, visibleKeys) {
    if (homes) homes.closed(closingKey);
    else if (shouldShowLibrary(closingKey, visibleKeys)) showLibrary();
  }

  /** 다른 프로세스가 알린 창 닫힘을 주 프로세스 목록 규칙으로 처리한다. */
  function peerClosed(key) {
    if (!windowByKey.get(key)?.isRemote) return;
    windowByKey.delete(key);
    afterUserClose(key, closeContext(undefined).visibleKeys);
  }

  function keyOf(win) {
    for (const [key, other] of windowByKey) if (other === win) return key;
    return undefined;
  }

  async function toggleAlwaysOnTop(win) {
    if (!win || win.isDestroyed()) return false;
    const next = await pinning.toggle(win, keyOf(win));
    if (!win.isDestroyed()) emitWindowState(win);
    return next;
  }

  /** 다른 프로세스에 뜬 창을 같은 키로 등록한다(원격 창 Adapter). 이전 항목은 호출자가 정리한다. */
  function adopt(key, remoteWindow) {
    windowByKey.set(key, remoteWindow);
  }

  /** 창을 다른 프로세스로 옮길 때 넘길 모양. 크기는 그림자 여백을 포함한 최대화 전 값이다. */
  function shapeOf(win) {
    const { width, height } = win.getNormalBounds();
    return { size: { width, height }, maximized: win.isMaximized() };
  }

  /** 창이 처음 표시될 때까지 기다린다. 창 이동은 새 창이 보인 뒤에 원래 창을 닫아 화면 공백을 없앤다. */
  function whenShown(win) {
    if (win.isDestroyed()) return Promise.reject(new Error('Window was destroyed before it was shown'));
    if (win.isVisible()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      win.once('show', resolve);
      win.once('closed', () => reject(new Error('Window was closed before it was shown')));
    });
  }

  /** 저장 확인 없이 닫는다. 호출자가 이미 초안을 저장했을 때만 쓴다. */
  function closeWithoutFlush(win) {
    if (!win || win.isDestroyed()) return;
    permittedClose.add(win);
    win.close();
  }

  function createWindow(kind = 'library', id, { size, origin, alwaysOnTop = false, beforeShow } = {}) {
    const key = windowKey(kind, id);
    const existing = windowByKey.get(key);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      replaceOtherHome(key);
      return existing;
    }
    const options = windowFrame.options(windowKinds[kind], nativeTheme.shouldUseDarkColors);
    const win = new BrowserWindow({
      ...options,
      ...(size ? { width: Math.max(size.width, options.minWidth), height: Math.max(size.height, options.minHeight) } : {}),
      ...origin,
      ...(alwaysOnTop ? { alwaysOnTop: true } : {}),
      frame: false,
      show: false,
      webPreferences: {
        preload: preloadPath,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
      },
    });
    // closed 시점에는 win.webContents 접근이 'Object has been destroyed'로 실패한다.
    const contents = win.webContents;
    windows.add(win);
    approvedContents.add(contents);
    windowByKey.set(key, win);
    const reveal = () => {
      if (win.isDestroyed()) return;
      win.show();
      if (alwaysOnTop) {
        win.setAlwaysOnTop(true, PIN_LEVEL);
        emitWindowState(win);
      }
      windowFrame.afterShow(win);
      replaceOtherHome(key);
    };
    const prepared = beforeShow?.(contents);
    win.once('ready-to-show', () => { if (prepared) void prepared.then(reveal, reveal); else reveal(); });
    const sendWindowState = () => { if (!contents.isDestroyed()) contents.send('memoivy:window-state', windowState(win)); };
    for (const name of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'always-on-top-changed']) win.on(name, sendWindowState);
    win.webContents.on('will-navigate', (event, target) => {
      if (!isApprovedFrame(target)) {
        event.preventDefault();
        openExternal(target);
      }
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: 'deny' };
    });
    win.on('close', (event) => {
      if (quitApproved) return;
      if (isQuitting) { event.preventDefault(); return; }
      if (permittedClose.has(win)) { permittedClose.delete(win); return; }
      event.preventDefault();
      const hasOpenNote = [...windowByKey.keys()].some((windowKey) => windowKey.startsWith('note:'));
      void requestWindowClose(win, { hide: kind === 'library' && hasOpenNote });
    });
    win.on('closed', () => {
      windows.delete(win);
      approvedContents.delete(contents);
      if (windowByKey.get(key) === win) windowByKey.delete(key);
    });
    const target = rendererTarget(kind, id);
    const load = isPackaged ? win.loadURL(target) : win.loadURL(target).catch((error) => {
      console.error('Could not load the development renderer:', error.message);
      const host = (() => { try { return new URL(target).host; } catch { return target; } })();
      broadcast({ version: 1, event: 'error', error: { code: 'RENDERER_UNAVAILABLE', message: `Start the frontend development server on ${host}.` } });
    });
    void load;
    return win;
  }

  function pruneDeletedNotes(notes) {
    const liveIds = new Set(notes.map((note) => note.id));
    for (const [key, win] of windowByKey) {
      if (!key.startsWith('note:') || liveIds.has(key.slice(5)) || win.isDestroyed()) continue;
      // 원격 창은 closed 이벤트가 오지 않아 목록에서 바로 지운다.
      if (win.isRemote) windowByKey.delete(key);
      // A committed deletion must not flush the removed note's obsolete draft.
      permittedClose.add(win);
      win.close();
    }
  }

  function focusPrimary() {
    const win = windowByKey.get('library') || windows.values().next().value;
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
      return;
    }
    createWindow('library');
  }

  function revealAll() {
    for (const win of windows) {
      if (!win.isDestroyed()) { win.show(); win.focus(); }
    }
  }

  return {
    createWindow,
    requestWindowClose,
    pruneDeletedNotes,
    broadcast,
    broadcastError,
    assertSender,
    ackFlush,
    flushAll: () => Promise.all([...[...windows].map((win) => flushRenderer(win)), peers.flushAll()]),
    flushRenderer,
    windowState,
    toggleAlwaysOnTop,
    keyOf,
    adopt,
    shapeOf,
    /** 창을 옮기는 동안 원래 창에 고정 표시를 먼저 보여 준다. 실제 상태는 toggleAlwaysOnTop이 끝날 때 다시 알린다. */
    previewPinned: (win) => emitWindowState(win, { alwaysOnTop: true }),
    whenShown,
    closeWithoutFlush,
    peerClosed,
    forget: (key) => { if (windowByKey.get(key)?.isRemote) windowByKey.delete(key); },
    entry: (key) => windowByKey.get(key),
    localKeys: () => [...windowByKey].filter(([, win]) => !win.isRemote).map(([key]) => key),
    focusPrimary,
    revealAll,
    hasWindows: () => windowByKey.size > 0,
    homeOpened: replaceOtherHome,
    beginQuit: () => {
      if (quitApproved || isQuitting) return false;
      isQuitting = true;
      return true;
    },
    cancelQuit: () => { isQuitting = false; },
    approveQuit: () => { quitApproved = true; },
    isQuitApproved: () => quitApproved,
    isQuitting: () => isQuitting || quitApproved,
  };
}

module.exports = { createWindowManager };
