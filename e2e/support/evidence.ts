import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication } from 'playwright';

/** 실패 기록을 남길 폴더. CI만 정하며, 정하지 않으면 아무것도 기록하지 않는다. */
const keepDir = process.env.E2E_EVIDENCE_DIR;
/** 멈춘 앱에서 기록을 꺼내느라 정리가 막히지 않게 하는 제한 시간. */
const SEAL_TIMEOUT_MS = 5_000;

/**
 * 테스트 하나의 실패 기록: 앱마다 동작 순서(Playwright trace)와 마지막 화면을 남긴다.
 * 앱이 끝나면 꺼낼 수 없으므로 종료 직전에 임시로 저장하고(seal), 테스트가 실패했을 때만 남긴다(finish).
 */
export class Evidence {
  private readonly dir = keepDir ? mkdtempSync(path.join(tmpdir(), 'memoivy-e2e-evidence-')) : undefined;
  private readonly recording = new Set<ElectronApplication>();
  private sealed = 0;

  async record(app: ElectronApplication): Promise<void> {
    if (!this.dir) return;
    await app.context().tracing.start({ screenshots: true, snapshots: true });
    this.recording.add(app);
  }

  async seal(app: ElectronApplication): Promise<void> {
    if (!this.dir || !this.recording.delete(app)) return;
    this.sealed += 1;
    const name = path.join(this.dir, `app-${this.sealed}`);
    const save = Promise.allSettled([
      ...app.windows().map((page, i) => page.screenshot({ path: `${name}-window-${i + 1}.png`, timeout: SEAL_TIMEOUT_MS })),
      app.context().tracing.stop({ path: `${name}-trace.zip` }),
    ]);
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([save, new Promise((resolve) => { timer = setTimeout(resolve, SEAL_TIMEOUT_MS); })]);
    clearTimeout(timer);
  }

  /** 앱이 모두 끝난 뒤 부른다. */
  finish(failed: boolean, name: string): void {
    if (!this.dir || !keepDir) return;
    if (failed) cpSync(this.dir, path.join(keepDir, name), { recursive: true });
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
