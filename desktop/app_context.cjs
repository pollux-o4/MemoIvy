'use strict';
// 프로세스 역할(주 프로세스·메모 창 호스트)이 함께 쓰는 시작 문맥 SSoT: 데이터·프로필 경로, 렌더러 주소, 허용 프레임, CSP.

const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { absoluteDirectory, linuxDataHome, snapDataDirectory, legacyNotesPath: findLegacyNotes } = require('./data_paths.cjs');

const RENDERER_INDEX = path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
const DEFAULT_DEV_PORT = 15173;
const DEFAULT_DEV_URL = `http://127.0.0.1:${DEFAULT_DEV_PORT}`;

function overrideDataPath(env) {
  if (env.MEMOIVY_DATA_DIR === undefined) return undefined;
  const directory = absoluteDirectory(env.MEMOIVY_DATA_DIR);
  if (!directory) throw new Error('MEMOIVY_DATA_DIR must be an absolute non-root path');
  return directory;
}

/** app.whenReady 전에 한 번 만든다. profileName은 역할마다 다른 Chromium 프로필 폴더(동시 실행 잠금 충돌 방지). */
function createAppContext({ app, env = process.env, platform = process.platform, profileName = 'electron-profile' }) {
  const dataOverride = overrideDataPath(env);
  const snapDirectory = !dataOverride && platform === 'linux' ? snapDataDirectory(env) : undefined;
  const profileDirectory = dataOverride ?? snapDirectory;
  // 개발 렌더러 주소. 이미 쓰는 dev 서버와 겹치지 않게 검수용 포트로 바꿀 수 있다.
  const devUrl = env.MEMOIVY_RENDERER_URL || DEFAULT_DEV_URL;
  if (profileDirectory) app.setPath('userData', path.join(profileDirectory, profileName));
  // 기본 위치를 쓰는 주 프로세스는 그대로 두고, 다른 역할은 그 안의 하위 프로필을 쓴다.
  else if (profileName !== 'electron-profile') app.setPath('userData', path.join(app.getPath('userData'), profileName));

  function dataDirectory() {
    if (profileDirectory) return profileDirectory;
    const linuxHome = platform === 'linux' && linuxDataHome(env);
    return linuxHome ? path.join(linuxHome, 'memoivy') : path.join(app.getPath('appData'), 'MemoIvy');
  }

  function legacyNotesPath(dataDir) {
    // An explicit test or development directory must not discover real user data.
    return findLegacyNotes(dataDir, dataOverride ? {} : env, platform, snapDirectory);
  }

  function engineExecutable() {
    const name = platform === 'win32' ? 'memoivy-engine.exe' : 'memoivy-engine';
    return app.isPackaged
      ? path.join(process.resourcesPath, 'engine', name)
      : path.join(__dirname, '..', 'engine', 'target', 'debug', name);
  }

  /** 창 주소. language는 데이터를 받기 전에 정해야 하는 유일한 설정이라 주소에 싣는다(UI-003). */
  function rendererTarget(kind, id, language) {
    const query = new URLSearchParams({ window: kind });
    if (id) query.set('id', id);
    if (language) query.set('language', language);
    if (app.isPackaged) return `${pathToFileURL(RENDERER_INDEX).href}?${query}`;
    return `${devUrl}/?${query}`;
  }

  function isApprovedFrame(frameUrl) {
    try {
      const url = new URL(frameUrl);
      if (!app.isPackaged) return url.origin === devUrl;
      return url.protocol === 'file:' && path.resolve(fileURLToPath(url)) === path.resolve(RENDERER_INDEX);
    } catch { return false; }
  }

  function configureCsp(session) {
    const scriptSource = app.isPackaged ? "'self'" : `'self' 'unsafe-inline' ${devUrl}`;
    const connectSource = app.isPackaged ? "'self'" : `'self' ${devUrl} ${devUrl.replace(/^http/, 'ws')}`;
    const csp = `default-src 'self'; script-src ${scriptSource}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connectSource}; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'none'`;
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } }));
  }

  return { dataDirectory, legacyNotesPath, engineExecutable, rendererTarget, isApprovedFrame, configureCsp };
}

module.exports = { createAppContext, DEFAULT_DEV_PORT };
