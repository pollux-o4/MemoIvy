'use strict';

/**
 * 엔진 원격 Proxy: 고정 창 호스트가 engine_runtime과 같은 인터페이스로 주 프로세스의 엔진을 쓴다.
 * 엔진과 데이터 파일은 주 프로세스 하나만 소유해 쓰기 경합이 생기지 않는다. 스냅숏은 주 프로세스가 보내는 이벤트로 캐시한다.
 */
function createRemoteEngine(channel) {
  let currentSnapshot;
  // 응답과 이벤트는 순서가 뒤바뀌어 올 수 있어, 리비전이 줄어드는 스냅숏은 버린다.
  const keep = (snapshot) => {
    if (snapshot && !(currentSnapshot && snapshot.revision < currentSnapshot.revision)) currentSnapshot = snapshot;
  };
  return {
    async request(op, params) {
      const result = await channel.request('engine.request', { op, params });
      if (op === 'snapshot') keep(result);
      return result;
    },
    flush: () => channel.request('engine.flush'),
    snapshot: () => currentSnapshot,
    /** 주 프로세스 이벤트를 받아 최신 스냅숏을 유지한다(리비전 단조성은 주 프로세스가 보장). */
    observe(event) {
      if (event?.event === 'snapshot') keep(event.snapshot);
      else if (event?.event === 'error') keep(event.error?.snapshot);
    },
  };
}

module.exports = { createRemoteEngine };
