import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

/**
 * 테스트 시간 예산(SSoT): 테스트 하나가 이 시간을 넘기면 실패다. 멈춤·대기 누락·성능 퇴행을 결함으로 잡는다.
 * 기준은 CI 실측 최댓값의 약 2배다(2026-12 기준 단위 2.3초, e2e Windows 14.7초). 넘기면 테스트를 쪼개거나 원인을 고친다.
 */
const UNIT_BUDGET_MS = 5_000;
const E2E_BUDGET_MS = 30_000;
/** 조건 하나를 기다리는 시간. 조건이 맞으면 바로 넘어가므로 느린 환경에서만 길어진다. */
const E2E_POLL_MS = 10_000;
/** e2e 준비(엔진 빌드·Vite 기동)는 테스트가 아니라 한 번 드는 비용이라 따로 둔다. */
const E2E_SETUP_BUDGET_MS = 120_000;
/** 파일마다 데이터 폴더와 가상 화면이 달라 동시에 돌린다(코어 둘에 앱 하나). Linux 밖은 앱들이 화면 포커스 하나를 다퉈 차례로 돌린다. */
const E2E_WORKERS = process.platform === 'linux' ? Math.max(1, Math.floor(availableParallelism() / 2)) : 1;

export default defineConfig({
  test: {
    reporters: ['default', ...(process.env.GITHUB_ACTIONS ? ['github-actions', './e2e/support/failure-reporter.ts'] : [])],
    projects: [
      { test: { name: 'unit', include: ['frontend/**/*.test.ts', 'scripts/**/*.test.ts'], environment: 'node', setupFiles: ['frontend/test_support/korean_locale.ts'], testTimeout: UNIT_BUDGET_MS } },
      { test: { name: 'e2e', include: ['e2e/**/*.e2e.ts'], environment: 'node', globalSetup: 'e2e/support/setup.ts', testTimeout: E2E_BUDGET_MS, expect: { poll: { timeout: E2E_POLL_MS } }, hookTimeout: E2E_SETUP_BUDGET_MS, maxWorkers: E2E_WORKERS } },
    ],
  },
});
