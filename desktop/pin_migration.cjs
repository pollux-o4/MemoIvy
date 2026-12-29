'use strict';
// 고정 창 이동 전략(Strategy): 처음 고정할 때 창을 고정 창 호스트(XWayland)의 같은 자리로 옮긴다.
// 옮긴 창은 닫을 때까지 호스트에 남아 고정·해제를 그 자리에서 전환한다. Wayland에는 창 자리를 지정할 방법이 없어 되돌리면 자리를 잃기 때문이다(NOTE-001).
// 이동 순서: 자리 측정·초안 저장 → 새 창이 완성된 모습으로 표시됨(window_veil) → 이동 중 입력한 초안 저장 → 원래 창 닫기.

const { parseWindowKey } = require('./window_policy.cjs');

/**
 * @param windows 창 관리자(previewPinned·flushRenderer·shapeOf·adopt·forget·createWindow·closeWithoutFlush·broadcastError·isQuitting)
 * @param host 고정 창 호스트 연결(open·release)
 * @param locate (win) => Promise<anchor | undefined>  창의 현재 자리(window_locator)
 */
function createHostPinning({ windows, host, locate }) {
  const moving = new Set();

  /** 주 프로세스 창을 호스트로 옮긴다. 실패하거나 도중에 원래 창이 닫히면 원래 상태로 둔다. */
  async function pin(win, key) {
    if (!key || moving.has(key)) return false;
    moving.add(key);
    try {
      windows.previewPinned(win);
      const [anchor] = await Promise.all([locate(win), windows.flushRenderer(win)]);
      const { kind, id } = parseWindowKey(key);
      const remote = await host.open(kind, id, key, { ...windows.shapeOf(win), anchor });
      if (!win.isDestroyed()) await windows.flushRenderer(win);
      // 이동 중 사용자가 닫았거나 메모가 삭제됐다: 방금 연 호스트 창을 버려 닫은 창이 되살아나지 않게 한다.
      if (win.isDestroyed()) { host.release(key); return false; }
      windows.adopt(key, remote);
      windows.closeWithoutFlush(win);
      return true;
    } catch (error) {
      host.release(key); // 여는 도중 실패했어도 호스트에 남은 창이 없게 한다
      if (!win.isDestroyed()) windows.broadcastError('PIN_FAILED', error.message);
      return false;
    } finally {
      moving.delete(key);
    }
  }

  /** 호스트가 비정상 종료하면 그 창을 고정 해제 상태로 다시 연다. 엔진은 주 프로세스에 있어 저장된 데이터는 남는다. 종료 중에는 열지 않는다. */
  function recover(keys) {
    if (windows.isQuitting()) return;
    for (const key of keys) {
      windows.forget(key);
      const { kind, id } = parseWindowKey(key);
      windows.createWindow(kind, id);
    }
    windows.broadcastError('PIN_HOST_EXITED', 'The pinned window process stopped. Pinned windows were reopened unpinned.');
  }

  return { toggle: pin, recover };
}

module.exports = { createHostPinning };
