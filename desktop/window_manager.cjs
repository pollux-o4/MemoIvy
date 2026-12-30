'use strict';

const { randomUUID } = require('node:crypto');
const { isExpanded } = require('./window_expansion.cjs');
const { homeToReplace, shouldShowLibrary, windowKey } = require('./window_policy.cjs');
const { RENDERER_FLUSH_TIMEOUT_MS } = require('./timeouts.cjs');

// 창 고정(항상 위) 수준. 'floating'은 Windows·X11에서 일반 앱 창 위에 남는다.
const PIN_LEVEL = 'floating';

/** 창을 끄는 동안 자리 저장이 거듭되지 않도록 모으는 시간. */
const LAYOUT_SETTLE_MS = 300;
const noLayout = Object.freeze({ get: () => undefined, changed: () => {}, closed: () => {} });

/**
 * 다중 BrowserWindow 생명주기·홈 자리 교체·초안 저장(flush) 조율을 맡는 Mediator.
 * 창 목록(windowByKey)은 이 프로세스가 아는 모든 창의 SSoT다. 다른 프로세스에 뜬 창은 같은 모양의 원격 창 Adapter로 등록한다.
 * - hosting: 다른 프로세스에 열 창. 없으면 모두 여기에 연다. Wayland에서는 메모 창을 호스트에 연다(note_hosting).
 * - layout: 메모 창 배치 기억(window_layout). placeOnScreen은 화면 밖 자리를 보정한다.
 * - homes: 홈 자리 교체·목록 복귀 결정을 맡길 곳. 메모 창 호스트는 주 프로세스에 위임한다.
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
  hosting,
  layout = noLayout,
  placeOnScreen = (bounds) => bounds,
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

  /** 종료할 때 열린 창들의 초안을 저장한다. 이미 닫혔거나 저장을 기다리는 사이 닫힌 창은 남은 초안이 없어 종료를 막지 않는다. */
  async function flushOpenWindow(win) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    await Promise.race([flushRenderer(win), new Promise((resolve) => win.once('closed', resolve))]);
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

  /** 지금 자리·크기·고정 여부를 기억하게 한다. 최대화 중이면 되돌아갈 크기다. */
  function rememberLayout(win) {
    if (win.isDestroyed()) return;
    const key = keyOf(win);
    if (key?.startsWith('note:')) layout.changed(key, { bounds: win.getNormalBounds(), pinned: win.isAlwaysOnTop() });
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
          rememberLayout(win);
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

  function emitWindowState(win) {
    if (win && !win.isRemote && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('memoivy:window-state', windowState(win));
    }
  }

  /** 사용자가 닫은 창 뒤에 목록을 다시 띄울지 정한다. 메모 창 호스트는 창 전체를 아는 주 프로세스에 맡긴다. */
  function afterUserClose(closingKey, visibleKeys) {
    if (homes) { homes.closed(closingKey); return; }
    layout.closed(closingKey);
    if (shouldShowLibrary(closingKey, visibleKeys)) showLibrary();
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

  function toggleAlwaysOnTop(win) {
    if (!win || win.isDestroyed()) return false;
    const next = !win.isAlwaysOnTop();
    win.setAlwaysOnTop(next, PIN_LEVEL);
    emitWindowState(win);
    rememberLayout(win);
    return next;
  }

  /** 다른 프로세스에 뜬 창을 같은 키로 등록한다(원격 창 Adapter). 이전 항목은 호출자가 정리한다. */
  function adopt(key, remoteWindow) {
    windowByKey.set(key, remoteWindow);
  }

  /** 창이 처음 표시될 때까지 기다린다. */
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

  function createWindow(kind = 'library', id, placement) {
    const key = windowKey(kind, id);
    const existing = windowByKey.get(key);
    if (hosting && kind === 'note' && (!existing || existing.isDestroyed())) { void hosting.open(kind, id, key); return undefined; }
    return createLocalWindow(kind, id, placement);
  }

  function createLocalWindow(kind, id, placement) {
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
    const { bounds, pinned = false } = placement ?? layout.get(key) ?? {};
    const place = bounds && placeOnScreen(bounds);
    const win = new BrowserWindow({
      ...options,
      ...(place ? { x: place.x, y: place.y, width: Math.max(place.width, options.minWidth), height: Math.max(place.height, options.minHeight) } : {}),
      ...(pinned ? { alwaysOnTop: true } : {}),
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
      if (pinned) {
        win.setAlwaysOnTop(true, PIN_LEVEL);
        emitWindowState(win);
      }
      windowFrame.afterShow(win);
      replaceOtherHome(key);
    };
    win.once('ready-to-show', reveal);
    let settling;
    for (const name of ['move', 'resize']) win.on(name, () => { clearTimeout(settling); settling = setTimeout(() => rememberLayout(win), LAYOUT_SETTLE_MS); });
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
      clearTimeout(settling);
      windows.delete(win);
      approvedContents.delete(contents);
      if (windowByKey.get(key) === win) windowByKey.delete(key);
    });
    const target = rendererTarget(kind, id, getSnapshot()?.preferences?.language);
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
    createLocalWindow,
    requestWindowClose,
    pruneDeletedNotes,
    broadcast,
    broadcastError,
    assertSender,
    ackFlush,
    flushAll: () => Promise.all([...[...windows].map((win) => { rememberLayout(win); return flushOpenWindow(win); }), peers.flushAll()]),
    flushRenderer,
    windowState,
    toggleAlwaysOnTop,
    keyOf,
    adopt,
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
