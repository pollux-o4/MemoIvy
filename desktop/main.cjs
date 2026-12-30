'use strict';
// 조합 루트: 프로세스 역할(주 프로세스 / 메모 창 호스트)을 고르고 협력 모듈을 연결한다.

const electron = require('electron');
const { app, BrowserWindow, dialog, ipcMain, screen, shell, session, nativeTheme, Menu } = electron;
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const windowKinds = require('./window_kinds.json');
const { createAppContext } = require('./app_context.cjs');
const { windowFrame } = require('./window_chrome.cjs');
const { isSafeExternal, openExternal } = require('./external_links.cjs');
const { createEngineRuntime } = require('./engine_runtime.cjs');
const { createWindowManager } = require('./window_manager.cjs');
const { installIpc } = require('./ipc_router.cjs');
const { displayServer, toolkitTheme } = require('./display_server.cjs');
const { OPENING_PATIENCE_MS } = require('./timeouts.cjs');
const { missingSwitches, toArgs, applySwitches, forwardedArgs, PROCESS_MODEL_SWITCHES, HOST_INHERITED_SWITCHES } = require('./chromium_switches.cjs');
const { createWindowLayout, reachable } = require('./window_layout.cjs');
const { createPinHostClient } = require('./pin_host_client.cjs');
const { createNoteHosting } = require('./note_hosting.cjs');
const { runPinHost } = require('./pin_host_role.cjs');
const { runEngineRequest, runLegacyImport } = require('./engine_requests.cjs');
const { validateWindowTarget, isId } = require('./ipc_validation.cjs');
const { parseWindowKey, windowKey } = require('./window_policy.cjs');
const { createStartupTrace } = require('./startup_trace.cjs');

const PIN_HOST_ROLE = '--memoivy-role=pin-host';
const isPinHost = process.argv.includes(PIN_HOST_ROLE);
const preloadPath = path.join(__dirname, 'preload.cjs');

const trace = createStartupTrace({ app, launchedAt: isPinHost ? undefined : process.env.MEMOIVY_STARTUP_TRACE });
trace.mark('main');

app.setName('MemoIvy');
if (process.platform === 'win32') app.setAppUserModelId('io.github.pollux_o4.MemoIvy');
if (process.platform === 'linux') {
  app.setDesktopName('io.github.pollux_o4.MemoIvy.desktop');
  app.commandLine.appendSwitch('class', 'io.github.pollux_o4.MemoIvy');
}
const gtkTheme = toolkitTheme(process.platform, process.env);
if (gtkTheme) {
  process.env.GTK_THEME = gtkTheme; // GTK가 켜지기 전에만 효력이 있다.
  // 첫 창이 뜨면 거둔다. 남겨 두면 앱이 여는 브라우저 같은 다른 프로그램까지 이 테마로 뜬다.
  app.once('browser-window-created', (_event, win) => win.once('show', () => { delete process.env.GTK_THEME; }));
}
const display = displayServer(process.platform, process.env);
// 시작 전에만 유효한 스위치가 빠졌으면 붙여서 한 번 재실행한다(창·단일 인스턴스 잠금 전). 호스트는 주 프로세스가 스위치를 붙여 띄운다.
const relaunchArgs = isPinHost ? [] : toArgs(missingSwitches(display.launchSwitches, process.argv));
if (relaunchArgs.length > 0) {
  app.relaunch({ args: [...process.argv.slice(1), ...relaunchArgs] });
  app.exit(0);
}
applySwitches(app.commandLine, PROCESS_MODEL_SWITCHES, process.argv);
const context = createAppContext({ app, profileName: isPinHost ? 'pin-host-profile' : 'electron-profile' });
const frame = windowFrame(process.platform);

if (isPinHost) {
  runPinHost({ electron, context, windowFrame: frame, windowKinds, preloadPath, createWindowManager, installIpc, openExternal });
} else {
  runPrimary();
}

function runPrimary() {
  // 재실행으로 넘기는 프로세스는 잠금을 잡지 않고 끝나며, 아래 앱 시작도 건너뛴다.
  const gotLock = relaunchArgs.length === 0 && app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); return; }

  const openExternalWithoutWaiting = (url) => {
    void openExternal(url, (target) => shell.openExternal(target)).catch((error) => console.error('External link failed:', error.message));
  };

  const layout = createWindowLayout({ file: path.join(app.getPath('userData'), 'window-layout.json'), fs });
  let windowManager;
  let pinHost;
  const engineRuntime = createEngineRuntime({
    dataDirectory: context.dataDirectory,
    legacyNotesPath: context.legacyNotesPath,
    engineExecutable: context.engineExecutable,
    fs,
    onSnapshot: (snapshot) => {
      windowManager.broadcast({ version: 1, event: 'snapshot', snapshot });
      windowManager.pruneDeletedNotes(snapshot.notes);
      layout.prune(new Set(snapshot.notes.map((note) => windowKey('note', note.id))));
    },
    onEvent: (event) => windowManager.broadcast(event),
    onError: (error) => windowManager.broadcast({ version: 1, event: 'error', error }),
  });

  let noteHosting;
  if (display.notes === 'host') {
    pinHost = createPinHostClient({
      spawnHost: () => spawn(process.execPath, [
        ...(app.isPackaged ? [] : [app.getAppPath()]),
        PIN_HOST_ROLE,
        ...forwardedArgs(HOST_INHERITED_SWITCHES, process.argv),
        ...toArgs(display.pinHostSwitches),
      ], {
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        env: process.env,
      }),
      // 호스트 요청도 렌더러 IPC와 같은 검증 규칙(engine_requests·ipc_validation)을 거친다.
      handlers: {
        'engine.request': ({ op, params }) => (op === 'importLegacy' ? runLegacyImport(engineRuntime, params?.path) : runEngineRequest(engineRuntime, op, params)),
        'engine.flush': () => engineRuntime.flush(),
        'layout.changed': ({ key, state }) => layout.changed(key, state),
        'home.opened': ({ key }) => windowManager.homeOpened(key),
        'window.closed': ({ key }) => {
          // 목록 복귀 판단(peerClosed)이 원격 항목을 봐야 해서 먼저 하고, 실패해도 호스트 유휴 정리는 거른다.
          try { windowManager.peerClosed(key); } finally { pinHost.forget(key); }
          if (!windowManager.hasWindows()) app.quit();
        },
        'window.openElsewhere': ({ kind, id }) => {
          if (kind === 'note' ? !isId(id) : !validateWindowTarget(kind, id)) throw new TypeError('Invalid window target');
          windowManager.createWindow(kind, id);
        },
      },
      onHostLost: (keys) => noteHosting.recover(keys),
      onForget: (key) => windowManager.forget(key),
      isDark: () => nativeTheme.shouldUseDarkColors,
    });
    nativeTheme.on('updated', pinHost.syncTheme);
  }

  windowManager = createWindowManager({
    BrowserWindow,
    nativeTheme,
    windowKinds,
    windowFrame: frame,
    preloadPath,
    isPackaged: app.isPackaged,
    rendererTarget: context.rendererTarget,
    isApprovedFrame: context.isApprovedFrame,
    flushEngine: () => engineRuntime.flush(),
    openExternal: openExternalWithoutWaiting,
    getSnapshot: () => engineRuntime.snapshot(),
    placeOnScreen: (bounds) => reachable(bounds, screen.getAllDisplays()),
    // Wayland의 주 프로세스 창은 자리를 (0, 0)으로 알려 주므로 기억하지 않는다. 자리는 호스트가 알린다.
    layout: display.positions ? layout : { ...layout, changed: () => {} },
    ...(pinHost ? { hosting: { open: (...target) => noteHosting.open(...target) }, peers: pinHost } : {}),
  });
  if (pinHost) noteHosting = createNoteHosting({ windows: windowManager, host: pinHost, placementOf: layout.get });

  async function doQuit() {
    if (!windowManager.beginQuit()) return;
    try {
      await windowManager.flushAll();
      await engineRuntime.flush();
      await engineRuntime.close();
      pinHost?.stop();
      windowManager.approveQuit();
      app.quit();
    } catch (error) {
      windowManager.cancelQuit();
      windowManager.broadcastError('QUIT_FLUSH_FAILED', error.message);
      windowManager.revealAll();
    }
  }

  // 엔진은 Chromium 준비를 기다릴 이유가 없다. 먼저 띄워 창이 열릴 때 데이터가 준비돼 있게 한다(PERF-003).
  const engineReady = engineRuntime.launch().then(() => trace.mark('snapshot')).catch(engineRuntime.setFailure);

  app.on('second-instance', () => windowManager.focusPrimary());
  app.whenReady().then(async () => {
    trace.mark('ready');
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    context.configureCsp(session);
    installIpc({
      ipcMain,
      dialog,
      fs,
      engineRuntime,
      windowManager,
      openExternal: (url) => openExternal(url, (target) => shell.openExternal(target)),
    });
    await Promise.race([engineReady, delay(OPENING_PATIENCE_MS)]);
    windowManager.createWindow('library');
    pinHost?.warm();
    void engineReady.then(() => {
      if (!engineRuntime.snapshot()) return; // 엔진이 뜨지 못했으면 열 메모가 없다. 실패는 setFailure가 알린다.
      for (const key of layout.pinnedOpenKeys()) { const { kind, id } = parseWindowKey(key); windowManager.createWindow(kind, id); }
    });
    app.on('activate', () => { if (!windowManager.hasWindows()) windowManager.createWindow('library'); });
  }).catch((error) => {
    console.error('MemoIvy startup failed:', error);
    app.quit();
  });
  app.on('before-quit', (event) => {
    if (windowManager.isQuitApproved()) return;
    event.preventDefault();
    void doQuit();
  });
  // 메모 창이 호스트에만 남아 있으면 주 프로세스 창이 모두 닫혀도 앱은 계속 돈다.
  app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !windowManager.hasWindows()) app.quit(); });
  const signalQuit = () => app.quit();
  process.on('SIGINT', signalQuit);
  process.on('SIGTERM', signalQuit);
}

module.exports = { dataDirectory: context.dataDirectory, legacyNotesPath: context.legacyNotesPath, isSafeExternal };
