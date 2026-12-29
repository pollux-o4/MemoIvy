'use strict';
// 엔진 요청 실행 규칙 SSoT: 렌더러 IPC와 고정 창 호스트 통로가 같은 검증·복구 옵션으로 엔진을 부른다.

const { validateRequest } = require('./ipc_validation.cjs');

/**
 * 검증한 요청을 엔진에 보낸다. 실패는 code·snapshot을 가진 Error로 던진다.
 * 엔진이 죽었거나 시간 초과로 끊겼으면 먼저 다시 띄운다. 쓰기도 기준 revision으로 충돌을 판정하므로 새 엔진에 보내도 안전하다.
 */
function runEngineRequest(engine, op, params) {
  validateRequest(op, params);
  return engine.request(op, params, { recover: true, markFailureOnTransportError: true });
}

/**
 * 창의 첫 화면에 쓸 스냅숏(PERF-003). 이미 받은 최신 상태가 있으면 엔진에 다시 묻지 않는다.
 * 창은 구독을 시작한 뒤 스냅숏을 한 번 더 요청하므로, 그 사이의 변경도 놓치지 않는다.
 */
async function openingSnapshot(engine) {
  return engine.snapshot() ?? (await runEngineRequest(engine, 'snapshot', {})).snapshot;
}

/** 사용자가 고른 파일 가져오기. 경로 선택은 호출한 프로세스의 대화상자가 맡는다. */
function runLegacyImport(engine, filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 4096) throw new TypeError('Invalid import path');
  return engine.request('importLegacy', { path: filePath }, { recover: true });
}

const toEnvelope = (error) => ({ __memoivyError: { code: error.code || 'ENGINE_ERROR', message: error.message, snapshot: error.snapshot } });

module.exports = { runEngineRequest, openingSnapshot, runLegacyImport, toEnvelope };
