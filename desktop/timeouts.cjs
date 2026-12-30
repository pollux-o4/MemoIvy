'use strict';
// 데스크톱 대기 시간 SSoT. 바깥 대기는 안쪽 대기와 그 실패 처리보다 길어야 실제 사유(엔진 시간 초과 등)가 먼저 보고된다.

/** 엔진 요청 하나의 응답 대기. 넘기면 엔진을 실패로 보고 다음 요청에서 다시 띄운다. */
const ENGINE_REQUEST_TIMEOUT_MS = 15_000;
/** 프로세스 간 RPC(메모 창 호스트 ↔ 주 프로세스). 엔진 요청을 중계하므로 엔진 대기보다 길다. */
const PEER_REQUEST_TIMEOUT_MS = ENGINE_REQUEST_TIMEOUT_MS + 5_000;
/** 창 닫기·종료 전 렌더러 초안 저장. 진행 중 쓰기와 최신 쓰기(저장 큐 최대 2건)가 각각 엔진 대기를 다 쓸 수 있다. */
const RENDERER_FLUSH_TIMEOUT_MS = 2 * PEER_REQUEST_TIMEOUT_MS + 5_000;

/** 첫 창이 첫 스냅숏을 기다리는 한도(PERF-003). 보통은 이미 와 있고, 엔진이 늦으면 창 틀을 먼저 띄운다. */
const OPENING_PATIENCE_MS = 60;

module.exports = { OPENING_PATIENCE_MS, ENGINE_REQUEST_TIMEOUT_MS, PEER_REQUEST_TIMEOUT_MS, RENDERER_FLUSH_TIMEOUT_MS };
