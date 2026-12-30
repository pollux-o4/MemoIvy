'use strict';
// 주 프로세스 쪽 메모 창 호스트 연결: 호스트 프로세스 수명(미리 시작·종료·비정상 종료 감지)과 원격 창 Adapter를 맡는다.
// 호스트는 앱이 뜬 직후 미리 준비(warm)해 첫 메모도 바로 열리고, 앱이 끝날 때 함께 내려간다.
// 수명 상태: 없음 → 시작 중(ready 대기) → 실행 → 종료 중(exit 대기) → 없음. 종료 중인 호스트는 재사용하지 않고,
// 새 호스트는 이전 호스트가 끝난 뒤에 띄워 같은 프로필 폴더의 잠금이 겹치지 않는다.

const { createPeerChannel } = require('./peer_channel.cjs');

const unavailable = (message) => Object.assign(new Error(message), { code: 'PIN_HOST_UNAVAILABLE' });

/**
 * @param spawnHost () => ChildProcess  IPC 포트를 가진 호스트 프로세스를 띄운다.
 * @param handlers 호스트가 주 프로세스에 보내는 요청 처리표(엔진·창 이동·목록 규칙).
 * @param onHostLost (keys) => void  호스트가 메모 창을 가진 채 예기치 않게 끝났을 때.
 * @param isDark () => boolean  주 프로세스의 현재 테마. 호스트 창은 항상 이 값을 따른다.
 * @param onForget (key) => void  원격 창이 사라져 창 관리자 목록에서 지워야 할 때(목록 SSoT 유지).
 */
function createPinHostClient({ spawnHost, handlers, onHostLost, onForget = () => {}, isDark = () => false, readyTimeoutMs = 15000 }) {
  const keys = new Set();
  let host; // 실행 중이거나 시작 중인 호스트
  let stopped = false; // 앱이 끝나는 중이면 새로 띄우지 않는다
  let exiting = Promise.resolve(); // 종료 중인 이전 호스트가 끝나면 풀린다

  function start() {
    const child = spawnHost();
    const current = { child, stopping: false };
    const exited = new Promise((resolve) => child.once('exit', resolve));
    let readyTimer;
    current.ready = new Promise((resolve, reject) => {
      current.markReady = () => { clearTimeout(readyTimer); current.isReady = true; resolve(); };
      readyTimer = setTimeout(() => { reject(unavailable('Pin host did not start')); retire(current); child.kill?.(); }, readyTimeoutMs);
      exited.then(() => { clearTimeout(readyTimer); reject(unavailable('Pin host exited before it was ready')); });
    });
    current.ready.catch(() => undefined);
    current.channel = createPeerChannel(child, { handlers: { ...handlers, 'host.ready': () => current.markReady() } });
    exited.then(() => {
      current.channel.close('Pin host exited');
      if (host !== current) return;
      host = undefined;
      const lost = [...keys];
      keys.clear();
      if (lost.length > 0) onHostLost(lost);
    });
    // IPC 오류는 살아 있는 호스트를 남길 수 있어 확실히 끝낸다. 정리는 exit 한 곳에서 한다.
    child.once('error', () => child.kill?.());
    current.exited = exited;
    return current;
  }

  /** 호스트를 현재 자리에서 떼어 낸다. 남은 메모 창은 없다고 보고 exit에서 복구하지 않는다. */
  function retire(current) {
    if (host !== current) return;
    host = undefined;
    current.stopping = true;
    exiting = current.exited;
  }

  async function connected() {
    if (!host) {
      await exiting;
      if (stopped) throw unavailable('Pin host stopped');
      host ??= start();
    }
    const current = host;
    await current.ready;
    return current.channel;
  }

  function stop() {
    stopped = true;
    const current = host;
    if (!current) return;
    retire(current);
    keys.clear();
    // 호스트는 quit 알림이나 통로 끊김 중 먼저 오는 쪽으로 끝난다.
    // 뜨는 중인 호스트는 아직 알림을 듣지 못해 남을 수 있고, 지킬 창도 없으므로 바로 끝낸다.
    if (!current.isReady) { current.channel.close('Pin host stopped'); current.child.kill?.('SIGKILL'); return; }
    current.channel.notify('host.quit');
    current.channel.close('Pin host stopped');
    current.child.disconnect?.();
  }

  function syncTheme() { host?.channel.notify('theme', { dark: isDark() }); }

  function forget(key) {
    if (!keys.delete(key)) return;
    onForget(key);
  }

  /** 원격 창 Adapter: 창 관리자가 쓰는 BrowserWindow 부분 인터페이스를 호스트 요청으로 옮긴다. */
  function remoteWindow(key) {
    const notify = (method) => () => host?.channel.notify(method, { key });
    return Object.freeze({
      isRemote: true,
      key,
      isDestroyed: () => !keys.has(key),
      // 정책상 호스트의 메모 창은 항상 보이는 작업 창으로 본다(호스트 창의 최소화는 목록 복귀 판단에 쓰지 않는다).
      isVisible: () => keys.has(key),
      isMinimized: () => false,
      isMaximized: () => false,
      isFullScreen: () => false,
      restore: () => {},
      hide: () => {},
      show: notify('window.focus'),
      focus: notify('window.focus'),
      /** 저장 확인 없이 닫는다(삭제된 메모처럼 초안이 무의미할 때). */
      close() { host?.channel.notify('window.close', { key }); forget(key); },
      /** 호스트에서 초안을 저장한 뒤 닫는다. replaced면 목록 복귀 판단을 건너뛴다. */
      async requestClose({ replaced = false } = {}) {
        await host?.channel.request('window.requestClose', { key, replaced });
        forget(key);
      },
    });
  }

  return {
    /** 창을 열기 전에 호스트를 띄워 둔다. 실패는 실제로 열 때 알린다. */
    warm() { connected().catch(() => undefined); },
    /** 호스트에 창을 연다. 원격 창은 바로 쓸 수 있고 shown은 화면에 뜨면 끝난다. */
    open(kind, id, key, placement) {
      keys.add(key);
      const show = async () => {
        const channel = await connected();
        syncTheme();
        if (keys.has(key)) await channel.request('window.open', { kind, id, placement });
      };
      return { window: remoteWindow(key), shown: show() };
    },
    /** 호스트에서 사용자가 창을 닫았다는 알림을 반영한다. */
    forget,
    broadcast(event) { if (host && keys.size > 0) host.channel.notify('event', event); },
    async flushAll() { if (host && keys.size > 0) await host.channel.request('windows.flushAll'); },
    syncTheme,
    stop,
    isRunning: () => Boolean(host),
    openCount: () => keys.size,
  };
}

module.exports = { createPinHostClient };
