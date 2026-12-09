'use strict';
// 엔진 요청 실행 규칙 SSoT: 렌더러 IPC와 고정 창 호스트 통로가 같은 검증·복구 옵션으로 엔진을 부른다.

const { validateRequest } = require('./ipc_validation.cjs');

const RECOVERY_OPS = new Set(['snapshot', 'readAsset', 'flush']);

/** 검증한 요청을 엔진에 보낸다. 실패는 code·snapshot을 가진 Error로 던진다. */
function runEngineRequest(engine, op, params) {
  validateRequest(op, params);
  return engine.request(op, params, { recover: RECOVERY_OPS.has(op), markFailureOnTransportError: true });
}

/** 사용자가 고른 파일 가져오기. 경로 선택은 호출한 프로세스의 대화상자가 맡는다. */
function runLegacyImport(engine, filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 4096) throw new TypeError('Invalid import path');
  return engine.request('importLegacy', { path: filePath }, { recover: true });
}

const toEnvelope = (error) => ({ __memoivyError: { code: error.code || 'ENGINE_ERROR', message: error.message, snapshot: error.snapshot } });

module.exports = { runEngineRequest, runLegacyImport, toEnvelope };
