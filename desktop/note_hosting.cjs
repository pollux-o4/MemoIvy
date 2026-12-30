'use strict';
// 메모 창 호스팅: Wayland에서는 앱이 창 자리를 읽거나 정할 수 없어 메모 창을 처음부터 XWayland 호스트 프로세스에 연다(NOTE-001).
// 창이 한 곳에만 살아 고정·해제 때 옮길 일이 없다. 목록·캔버스는 주 프로세스(네이티브 Wayland)에 남아 터치패드 확대를 지킨다.

const { parseWindowKey } = require('./window_policy.cjs');

/**
 * @param windows 창 관리자(adopt·forget·createLocalWindow·broadcastError·isQuitting)
 * @param host 호스트 연결(open)
 * @param placementOf (key) => { bounds, pinned } | undefined  기억한 배치
 */
function createNoteHosting({ windows, host, placementOf }) {
  function openLocally(key, code, message) {
    windows.forget(key);
    const { kind, id } = parseWindowKey(key);
    windows.createLocalWindow(kind, id);
    windows.broadcastError(code, message);
  }

  /** 목록에 먼저 등록해, 뜨는 동안 다시 열거나 목록을 닫아도 창 하나로 다룬다. */
  function open(kind, id, key) {
    const { window, shown } = host.open(kind, id, key, placementOf(key));
    windows.adopt(key, window);
    return shown.catch((error) => {
      if (window.isDestroyed() || windows.isQuitting()) return; // 뜨기 전에 닫혔거나 recover가 이미 처리했다
      window.close();
      openLocally(key, 'NOTE_HOST_UNAVAILABLE', error.message);
    });
  }

  /** 호스트가 비정상 종료하면 주 프로세스에 다시 연다. 같은 원인으로 호스트가 거듭 죽는 것을 막는다. 저장된 데이터는 엔진에 남아 있다. */
  function recover(keys) {
    if (windows.isQuitting()) return;
    for (const key of keys) openLocally(key, 'NOTE_HOST_EXITED', 'The note window process stopped. Notes were reopened without their position.');
  }

  return { open, recover };
}

module.exports = { createNoteHosting };
