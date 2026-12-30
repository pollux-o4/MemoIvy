'use strict';
// 메모 창 호스트 역할(XWayland): 자리를 기억하고 항상 위에 둘 수 있도록 메모 창을 띄운다. 엔진·창 목록 규칙은 주 프로세스에 위임하고, 렌더러 IPC는 주 프로세스와 같은 라우터를 쓴다.
// 주 프로세스와의 통로가 끊기면 곧바로 끝나 고아 프로세스가 남지 않는다.

const { createPeerChannel } = require('./peer_channel.cjs');
const { createRemoteEngine } = require('./remote_engine.cjs');
const { openingSnapshot } = require('./engine_requests.cjs');
const { reachable } = require('./window_layout.cjs');
const { addTouchpadInertia } = require('./touchpad_inertia.cjs');
const { windowKey } = require('./window_policy.cjs');

function runPinHost({ electron, context, windowFrame, windowKinds, preloadPath, createWindowManager, installIpc, openExternal }) {
  const { app, BrowserWindow, dialog, ipcMain, screen, shell, session, nativeTheme, Menu } = electron;
  let manager;
  /** app.exit은 창이 뜨는 무렵 창만 없애고 프로세스를 남길 수 있어 쓰지 않는다. 데이터는 주 프로세스가 갖고 초안은 종료 알림 전에 저장돼, 바로 끝내도 잃을 것이 없다. */
  const leave = () => process.kill(process.pid, 'SIGKILL');
  const channel = createPeerChannel(process, {
    handlers: {
      'window.open': async ({ kind, id, placement }) => {
        // 창 주소에 실을 언어를 알려면 데이터가 먼저 있어야 한다(UI-003). 받지 못해도 창은 연다.
        await openingSnapshot(engine).catch(() => undefined);
        await manager.whenShown(manager.createWindow(kind, id, placement));
      },
      'window.focus': ({ key }) => { const win = manager.entry(key); if (win && !win.isDestroyed()) { win.show(); win.focus(); } },
      'window.close': ({ key }) => manager.closeWithoutFlush(manager.entry(key)),
      'window.requestClose': ({ key, replaced }) => manager.requestWindowClose(manager.entry(key), { replaced: replaced === true }),
      'windows.flushAll': () => manager.flushAll(),
      event: (event) => { engine.observe(event); manager.broadcast(event); },
      // 테마는 주 프로세스가 정한다. 프로세스마다 따로 읽으면 창마다 밝기가 다를 수 있다.
      theme: ({ dark }) => { nativeTheme.themeSource = dark ? 'dark' : 'light'; },
      'host.quit': leave,
    },
    onClose: leave,
  });
  const engine = createRemoteEngine(channel);

  manager = createWindowManager({
    BrowserWindow,
    nativeTheme,
    windowKinds,
    windowFrame,
    preloadPath,
    isPackaged: app.isPackaged,
    rendererTarget: context.rendererTarget,
    isApprovedFrame: context.isApprovedFrame,
    flushEngine: () => engine.flush(),
    openExternal: (url) => { void openExternal(url, (target) => shell.openExternal(target)).catch(() => undefined); },
    getSnapshot: () => engine.snapshot(),
    placeOnScreen: (bounds) => reachable(bounds, screen.getAllDisplays()),
    layout: { get: () => undefined, changed: (key, state) => channel.notify('layout.changed', { key, state }), closed: () => {} },
    homes: {
      opened: (key) => channel.notify('home.opened', { key }),
      closed: (key) => channel.notify('window.closed', { key }),
    },
  });

  // 이 프로세스에 없는 창은 주 프로세스가 연다(Facade). 이미 뜬 창이면 여기서 앞으로 가져온다.
  const routedWindows = Object.create(manager);
  routedWindows.createWindow = (kind, id) => {
    const local = manager.entry(windowKey(kind, id));
    if (local && !local.isDestroyed()) return manager.createWindow(kind, id);
    void channel.request('window.openElsewhere', { kind, id }).catch((error) => manager.broadcastError('OPEN_FAILED', error.message));
    return undefined;
  };

  app.on('web-contents-created', (_event, contents) => addTouchpadInertia(contents));
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    context.configureCsp(session);
    installIpc({ ipcMain, dialog, engineRuntime: engine, windowManager: routedWindows, openExternal: (url) => openExternal(url, (target) => shell.openExternal(target)) });
    channel.notify('host.ready');
  });
  // 창이 모두 닫혀도 주 프로세스가 유휴 종료를 정한다.
  app.on('window-all-closed', () => {});
}

module.exports = { runPinHost };
