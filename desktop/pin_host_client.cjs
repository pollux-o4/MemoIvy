'use strict';
// 주 프로세스 쪽 고정 창 호스트 연결: 호스트 프로세스 수명(지연 시작·유휴 종료·비정상 종료 감지)과 원격 창 Adapter를 맡는다.
// 호스트는 고정 창이 생길 때만 뜨고, 마지막 고정 창이 사라진 뒤 idleMs가 지나면 내려가 평소 자원은 늘지 않는다.
// 수명 상태: 없음 → 시작 중(ready 대기) → 실행 → 종료 중(exit 대기) → 없음. 종료 중인 호스트는 재사용하지 않고,
// 새 호스트는 이전 호스트가 끝난 뒤에 띄워 같은 프로필 폴더의 잠금이 겹치지 않는다.

const { createPeerChannel } = require('./peer_channel.cjs');

const unavailable = (message) => Object.assign(new Error(message), { code: 'PIN_HOST_UNAVAILABLE' });

/**
 * @param spawnHost () => ChildProcess  IPC 포트를 가진 호스트 프로세스를 띄운다.
 * @param handlers 호스트가 주 프로세스에 보내는 요청 처리표(엔진·창 이동·목록 규칙).
 * @param onHostLost (keys) => void  호스트가 고정 창을 가진 채 예기치 않게 끝났을 때.
 * @param onForget (key) => void  원격 창이 사라져 창 관리자 목록에서 지워야 할 때(목록 SSoT 유지).
 */
function createPinHostClient({ spawnHost, handlers, onHostLost, onForget = () => {}, idleMs = 30000, readyTimeoutMs = 15000 }) {
  const keys = new Set();
  let host; // 실행 중이거나 시작 중인 호스트
  let exiting = Promise.resolve(); // 종료 중인 이전 호스트가 끝나면 풀린다
  let idleTimer;

  function start() {
    const child = spawnHost();
    const current = { child, stopping: false };
    const exited = new Promise((resolve) => child.once('exit', resolve));
    let readyTimer;
    current.ready = new Promise((resolve, reject) => {
      current.markReady = () => { clearTimeout(readyTimer); resolve(); };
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

  /** 호스트를 현재 자리에서 떼어 낸다. 남은 고정 창은 없다고 보고 exit에서 복구하지 않는다. */
  function retire(current) {
    if (host !== current) return;
    host = undefined;
    current.stopping = true;
    exiting = current.exited;
  }

  async function connected() {
    clearTimeout(idleTimer);
    if (!host) {
      await exiting;
      host ??= start();
    }
    const current = host;
    await current.ready;
    return current.channel;
  }

  function scheduleIdleStop() {
    clearTimeout(idleTimer);
    if (keys.size > 0 || !host) return;
    idleTimer = setTimeout(stop, idleMs);
    idleTimer.unref?.();
  }

  function stop() {
    clearTimeout(idleTimer);
    const current = host;
    if (!current) return;
    retire(current);
    keys.clear();
    // 호스트는 quit 알림이나 통로 끊김 중 먼저 오는 쪽으로 끝난다.
    current.channel.notify('host.quit');
    current.channel.close('Pin host stopped');
    current.child.disconnect?.();
  }

  function forget(key) {
    if (!keys.delete(key)) return;
    onForget(key);
    scheduleIdleStop();
  }

  /** 원격 창 Adapter: 창 관리자가 쓰는 BrowserWindow 부분 인터페이스를 호스트 요청으로 옮긴다. */
  function remoteWindow(key) {
    const notify = (method) => () => host?.channel.notify(method, { key });
    return Object.freeze({
      isRemote: true,
      key,
      isDestroyed: () => !keys.has(key),
      // 정책상 고정 창은 항상 보이는 작업 창으로 본다(호스트 창의 최소화는 목록 복귀 판단에 쓰지 않는다).
      isVisible: () => keys.has(key),
      isMinimized: () => false,
      isMaximized: () => false,
      isFullScreen: () => false,
      isAlwaysOnTop: () => true,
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
    /** 호스트에 고정 창을 열고 표시될 때까지 기다린다. */
    async open(kind, id, key, bounds) {
      const channel = await connected();
      await channel.request('window.open', { kind, id, bounds });
      keys.add(key);
      return remoteWindow(key);
    },
    /** 고정 해제 전: 호스트 창 초안을 저장하고 크기를 돌려받는다. 창은 새 창이 보인 뒤 release로 닫는다. */
    async detach(key) {
      if (!host || !keys.has(key)) throw unavailable('Pinned window is not open');
      return host.channel.request('window.flush', { key });
    },
    /** 주 창이 보이기 직전 호스트 창을 숨겨 두 창이 겹쳐 보이지 않게 한다. */
    hide(key) { host?.channel.notify('window.hide', { key }); },
    release(key) {
      host?.channel.notify('window.close', { key });
      forget(key);
    },
    /** 호스트에서 사용자가 창을 닫았다는 알림을 반영한다. */
    forget,
    broadcast(event) { if (host && keys.size > 0) host.channel.notify('event', event); },
    async flushAll() { if (host && keys.size > 0) await host.channel.request('windows.flushAll'); },
    stop,
    isRunning: () => Boolean(host),
    openCount: () => keys.size,
  };
}

module.exports = { createPinHostClient };
