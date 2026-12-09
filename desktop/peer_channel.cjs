'use strict';
// 프로세스 간 RPC 통로: Node IPC 포트(ChildProcess 또는 process) 위에 요청·응답 상관과 단방향 알림을 얹는다.
// 상관 표는 id → 대기 항목 Map이라 요청·응답·정리가 모두 O(1)이고, 응답·시간 초과·통로 종료 중 하나로 반드시 비워진다.

const { PEER_REQUEST_TIMEOUT_MS } = require('./timeouts.cjs');

const PROTOCOL_VERSION = 1;

/** 어떤 throw 값도 상대가 받을 수 있는 오류 응답으로 바꾼다. 응답이 빠지면 상대는 시간 초과까지 기다린다. */
function toWireError(error) {
  if (error instanceof Error) return { message: error.message, code: error.code || 'PEER_ERROR', snapshot: error.snapshot };
  return { message: String(error), code: 'PEER_ERROR' };
}

/**
 * @param port send(message)와 'message'·'disconnect' 이벤트를 가진 IPC 포트
 * @param handlers method → (params) => result | Promise. 요청과 알림 모두 이 표로 처리한다.
 */
function createPeerChannel(port, { handlers = {}, timeoutMs = PEER_REQUEST_TIMEOUT_MS, onClose = () => {} } = {}) {
  const pending = new Map();
  let nextId = 1;
  let closed = false;

  function rejectAll(error) {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    pending.clear();
  }

  function send(message) {
    if (closed) return false;
    try { port.send({ v: PROTOCOL_VERSION, ...message }); return true; } catch { return false; }
  }

  async function dispatch(message) {
    const handler = Object.hasOwn(handlers, message.method) ? handlers[message.method] : undefined;
    if (message.id === undefined) {
      if (handler) await Promise.resolve().then(() => handler(message.params)).catch(() => undefined);
      return;
    }
    try {
      if (!handler) throw Object.assign(new Error(`Unknown peer method: ${message.method}`), { code: 'PEER_UNKNOWN_METHOD' });
      send({ id: message.id, result: await handler(message.params) });
    } catch (error) {
      send({ id: message.id, error: toWireError(error) });
    }
  }

  function onMessage(message) {
    if (!message || message.v !== PROTOCOL_VERSION) return;
    if (message.method !== undefined) {
      if (typeof message.method === 'string') void dispatch(message);
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(Object.assign(new Error(message.error.message), message.error));
    else entry.resolve(message.result);
  }

  function close(reason = 'Peer channel closed') {
    if (closed) return;
    closed = true;
    port.off?.('message', onMessage);
    port.off?.('disconnect', onDisconnect);
    rejectAll(Object.assign(new Error(reason), { code: 'PEER_CLOSED' }));
    onClose(reason);
  }
  function onDisconnect() { close('Peer disconnected'); }

  port.on('message', onMessage);
  port.on('disconnect', onDisconnect);

  return {
    request(method, params) {
      if (closed) return Promise.reject(Object.assign(new Error('Peer channel closed'), { code: 'PEER_CLOSED' }));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(Object.assign(new Error(`Peer request timed out: ${method}`), { code: 'PEER_TIMEOUT' }));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        if (!send({ id, method, params })) {
          pending.delete(id);
          clearTimeout(timer);
          reject(Object.assign(new Error('Peer channel closed'), { code: 'PEER_CLOSED' }));
        }
      });
    },
    notify: (method, params) => send({ method, params }),
    close,
    pendingCount: () => pending.size,
    isClosed: () => closed,
  };
}

module.exports = { createPeerChannel };
