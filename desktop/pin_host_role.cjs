'use strict';
// 고정 창 호스트 역할(XWayland): 고정한 창만 띄운다. 엔진·창 목록 규칙은 주 프로세스에 위임하고, 렌더러 IPC는 주 프로세스와 같은 라우터를 쓴다.
// 주 프로세스와의 통로가 끊기면 곧바로 끝나 고아 프로세스가 남지 않는다.

const { createPeerChannel } = require('./peer_channel.cjs');
const { createRemoteEngine } = require('./remote_engine.cjs');
const { originOf } = require('./window_locator.cjs');
const { veil } = require('./window_veil.cjs');
const { windowKey } = require('./window_policy.cjs');

function runPinHost({ electron, context, windowFrame, windowKinds, preloadPath, createWindowManager, installIpc, openExternal }) {
  const { app, BrowserWindow, dialog, ipcMain, screen, shell, session, nativeTheme, Menu } = electron;
  let manager;
  const channel = createPeerChannel(process, {
    handlers: {
      'window.open': async ({ kind, id, size, maximized, anchor }) => {
        const origin = originOf(anchor, (point) => screen.screenToDipPoint(point));
        let cover;
        const win = manager.createWindow(kind, id, { size, origin, alwaysOnTop: true, beforeShow: (contents) => { cover = veil(contents); return cover.drawn; } });
        await manager.whenShown(win);
        if (!cover) return; // 이미 떠 있던 창
        if (maximized) win.maximize();
        await cover.lift();
      },
      'window.focus': ({ key }) => { const win = manager.entry(key); if (win && !win.isDestroyed()) { win.show(); win.focus(); } },
      'window.close': ({ key }) => manager.closeWithoutFlush(manager.entry(key)),
      'window.requestClose': ({ key, replaced }) => manager.requestWindowClose(manager.entry(key), { replaced: replaced === true }),
      'windows.flushAll': () => manager.flushAll(),
      event: (event) => { engine.observe(event); manager.broadcast(event); },
      // 테마는 주 프로세스가 정한다. 프로세스마다 따로 읽으면 옮기는 순간 밝기가 바뀔 수 있다.
      theme: ({ dark }) => { nativeTheme.themeSource = dark ? 'dark' : 'light'; },
      'host.quit': () => app.exit(0),
    },
    onClose: () => app.exit(0),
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
    // 고정·해제는 기본 전략(같은 프로세스)이 맡아 창이 자리를 지킨다.
    homes: {
      opened: (key) => channel.notify('home.opened', { key }),
      closed: (key) => channel.notify('window.closed', { key }),
    },
  });

  // 이 프로세스에 없는 창은 주 프로세스가 연다(Facade). 이미 고정된 창이면 여기서 앞으로 가져온다.
  const routedWindows = Object.create(manager);
  routedWindows.createWindow = (kind, id) => {
    const local = manager.entry(windowKey(kind, id));
    if (local && !local.isDestroyed()) return manager.createWindow(kind, id);
    void channel.request('window.openElsewhere', { kind, id }).catch((error) => manager.broadcastError('OPEN_FAILED', error.message));
    return undefined;
  };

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
