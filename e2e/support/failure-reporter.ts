import { appendFileSync } from 'node:fs';
import path from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';
import { currentContracts } from '../../scripts/lib/contracts.mjs';
import { failureSummary } from '../../scripts/lib/failure-summary.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const { GITHUB_STEP_SUMMARY: summaryFile, GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_RUN_ATTEMPT: attempt } = process.env;

/** 실패한 e2e를 CI 실행 요약에 적는다. CI 밖에서는 기본 출력으로 충분해 아무것도 하지 않는다. */
export default class FailureReporter implements Reporter {
  onTestRunEnd(modules: readonly TestModule[]): void {
    const suites = modules.filter((module) => module.project.name === 'e2e');
    if (!summaryFile || !suites.length) return;
    const failures = suites.flatMap((module) => [...module.children.allTests('failed')].map((test) => {
      const file = path.relative(root, module.moduleId).replaceAll('\\', '/');
      const error = test.result().errors?.[0];
      // 공용 도우미가 아니라 테스트 파일 안의 줄을 가리킨다.
      const line = error?.stacks?.find((frame) => frame.file.replaceAll('\\', '/').endsWith(file))?.line ?? test.location?.line;
      return { file, title: test.name, message: error?.message ?? '알 수 없는 오류', line };
    }));
    const link = (target: string, at?: number) => `${server}/${repo}/blob/${sha}/${target}${at ? `#L${at}` : ''}`;
    const text = failureSummary(failures, { contracts: currentContracts(), attempt: Number(attempt ?? 1), link });
    if (text) appendFileSync(summaryFile, `\n${text}`);
  }
}
