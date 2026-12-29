'use strict';
// 고정 창 이동 전략(Strategy): 고정하면 창을 고정 창 호스트(XWayland)로, 해제하면 주 프로세스(Wayland)로 옮긴다.
// 창 배치 상태는 local → moving → remote(그 반대)로만 바뀐다. moving 중인 키의 요청은 무시해 중복 이동을 막는다.
// 이동 순서: 원래 창 초안 저장 → 새 창 표시 확인 → 원래 창 닫기. 저장이 먼저라 새 창은 최신 데이터를 읽고, 표시가 먼저라 화면 공백이 없다.

const { parseWindowKey } = require('./window_policy.cjs');
const { hasKnownPosition, mergeMigrationBounds } = require('./window_bounds.cjs');

/**
 * @param windows 창 관리자(flushRenderer·boundsOf·adopt·entry·createWindow·whenShown·closeWithoutFlush·broadcastError)
 * @param host 고정 창 호스트 연결(open·detach·release)
 */
function createHostPinning({ windows, host }) {
  const moving = new Set();
  // 세션 내 고정 위치 기억: Wayland(xdg-shell)가 (0, 0)을 돌려줄 때 이전 고정 위치를 복원한다.
  const MAX_REMEMBERED_BOUNDS = 64;
  const rememberedBounds = new Map();
  function rememberBounds(key, bounds) {
    if (!hasKnownPosition(bounds)) return;
    rememberedBounds.delete(key);
    rememberedBounds.set(key, bounds);
    if (rememberedBounds.size > MAX_REMEMBERED_BOUNDS) {
      rememberedBounds.delete(rememberedBounds.keys().next().value);
    }
  }

  async function guarded(key, fallback, move) {
    if (!key || moving.has(key)) return fallback;
    moving.add(key);
    try {
      return await move();
    } finally {
      moving.delete(key);
    }
  }

  /** 주 프로세스 창을 호스트로 옮긴다. 실패하거나 도중에 원래 창이 닫히면 원래 상태로 둔다. */
  function pin(win, key) {
    return guarded(key, false, async () => {
      let opened = false;
      try {
        await windows.flushRenderer(win);
        const { kind, id } = parseWindowKey(key);
        const targetBounds = mergeMigrationBounds(windows.boundsOf(win), rememberedBounds.get(key));
        const remote = await host.open(kind, id, key, targetBounds);
        opened = true;
        // 이동 중 사용자가 닫았거나 메모가 삭제됐다: 방금 연 호스트 창을 버려 닫은 창이 되살아나지 않게 한다.
        if (win.isDestroyed?.()) { host.release(key); return false; }
        windows.adopt(key, remote);
        windows.closeWithoutFlush(win);
        return true;
      } catch (error) {
        if (opened) host.release(key);
        if (!win.isDestroyed?.()) windows.broadcastError('PIN_FAILED', error.message);
        return false;
      }
    });
  }

  /** 호스트 창을 주 프로세스로 되돌린다. 실패하면 원격 창 등록을 유지해 목록과 화면이 어긋나지 않는다. */
  function unpin(key) {
    return guarded(key, true, async () => {
      const remote = windows.entry(key);
      if (!remote?.isRemote) return false;
      try {
        const result = await host.detach(key);
        const bounds = result?.bounds ?? result?.size;
        rememberBounds(key, bounds);
        const { kind, id } = parseWindowKey(key);
        windows.forget(key);
        const local = windows.createWindow(kind, id, { bounds });
        try {
          await windows.whenShown(local);
        } catch (error) {
          windows.adopt(key, remote); // 주 창이 뜨지 못했다: 호스트 창을 계속 쓴다
          throw error;
        }
        host.hide(key);
        host.release(key);
        return false;
      } catch (error) {
        windows.broadcastError('UNPIN_FAILED', error.message);
        return true;
      }
    });
  }

  /** 호스트가 비정상 종료하면 고정 창을 고정 해제 상태로 다시 연다. 엔진은 주 프로세스에 있어 저장된 데이터는 남는다. 종료 중에는 열지 않는다. */
  function recover(keys) {
    if (windows.isQuitting()) return;
    for (const key of keys) {
      windows.forget(key);
      const { kind, id } = parseWindowKey(key);
      windows.createWindow(kind, id);
    }
    windows.broadcastError('PIN_HOST_EXITED', 'The pinned window process stopped. Pinned windows were reopened unpinned.');
  }

  return {
    toggle: (win, key) => (win.isRemote ? unpin(key) : pin(win, key)),
    unpin,
    recover,
    isMoving: (key) => moving.has(key),
  };
}

module.exports = { createHostPinning };
