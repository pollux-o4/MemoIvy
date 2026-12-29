'use strict';
// 창 위치 찾기 전략(Strategy): 다른 프로세스가 같은 자리에 창을 띄울 수 있도록 기준점(anchor)을 구한다. 못 구하면 undefined이고 배치는 OS가 정한다.
// - { origin }: 창 왼쪽 위 좌표를 OS가 바로 알려 준다(X11).
// - { pointer, offset }: Wayland는 창 좌표를 숨기므로, 같은 순간의 전역 포인터 위치와 창 안 포인터 위치를 짝지어 넘긴다. 창 위치 = pointer − offset.

const { setTimeout: delay } = require('node:timers/promises');

const LOCATE_TIMEOUT_MS = 400;
/** 두 소켓으로 나뉘어 오는 같은 순간의 알림 차이. 이 안에 새 위치가 안 오면 X 서버가 알던 위치가 이미 맞았던 것이다. */
const SOCKET_SKEW_MS = 40;

function locateByBounds(win) {
  const { x, y } = win.getBounds();
  return Promise.resolve({ origin: { x, y } });
}

/**
 * 창 위 포인터가 탐침 창으로 넘어가는 순간을 기다린다.
 * 넘어가기 직전의 마지막 이동 좌표를 쓰고, 그동안 움직임이 없었으면 탐침이 사라진 뒤 돌아온 좌표를 쓴다.
 */
function watchPointer(contents) {
  let offset;
  let left = false;
  const waiters = [];
  const until = (ready) => new Promise((resolve) => { if (ready()) resolve(); else waiters.push({ ready, resolve }); });
  const onInput = (_event, input) => {
    if (input.type === 'mouseLeave') left = true;
    else if ((input.type === 'mouseMove' || input.type === 'mouseEnter') && !(left && offset)) offset = { x: input.x, y: input.y };
    for (const { ready, resolve } of waiters) if (ready()) resolve();
  };
  contents.on('input-event', onInput);
  return {
    left: () => until(() => left),
    offset: () => until(() => left && offset !== undefined).then(() => offset),
    stop: () => { if (!contents.isDestroyed()) contents.off('input-event', onInput); },
  };
}

function createPointerLocator({ openProbe, timeoutMs = LOCATE_TIMEOUT_MS }) {
  return async function locateByPointer(win) {
    const watch = watchPointer(win.webContents);
    const expiry = new AbortController();
    let probe;
    let expired = false;
    const measure = async () => {
      probe = await openProbe();
      if (expired) { probe.close(); return undefined; }
      const stale = await probe.pointer();
      if (expired) return undefined;
      probe.show();
      const moved = probe.movedFrom(stale);
      moved.catch(() => undefined);
      await watch.left();
      const pointer = await Promise.race([moved, delay(SOCKET_SKEW_MS, stale)]);
      probe.close();
      return { pointer, offset: await watch.offset() };
    };
    try {
      // 포인터가 이 창 위에 없으면(키보드 조작 등) 짝지을 좌표가 오지 않는다. 고정 자체는 막지 않는다.
      return await Promise.race([measure(), delay(timeoutMs, undefined, { signal: expiry.signal })]);
    } catch {
      return undefined;
    } finally {
      expired = true;
      expiry.abort();
      probe?.close();
      watch.stop();
    }
  };
}

/** 기준점을 창 왼쪽 위 좌표(DIP)로 바꾼다. 전역 포인터는 물리 화소라 toDip으로 먼저 바꾼다. */
function originOf(anchor, toDip) {
  if (!anchor) return undefined;
  if (anchor.origin) return anchor.origin;
  const pointer = toDip(anchor.pointer);
  // X11은 화소 아래를 버리고 Wayland는 소수로 준다. 같은 쪽으로 버려야 1px 어긋나지 않는다.
  return { x: Math.round(pointer.x - Math.floor(anchor.offset.x)), y: Math.round(pointer.y - Math.floor(anchor.offset.y)) };
}

module.exports = { locateByBounds, createPointerLocator, originOf };
