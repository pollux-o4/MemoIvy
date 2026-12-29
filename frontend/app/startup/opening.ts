import { applyAppearance, readAppearance } from '../../shared/appearance';
import type { DesktopBridge, Opening } from '../../shared/engine_contract';

/** 첫 데이터를 이만큼만 기다린다(ms). 넘으면 창 틀을 먼저 보인다: 기다림이 길어질수록 앱이 켜졌는지 알 수 없다. */
const PATIENCE_MS = 150;

/**
 * 첫 그리기에 쓸 것을 모은다(PERF-003). 화면 코드와 데이터를 함께 받아, 제때 오면 창이 내용과 같이 나타난다.
 * 테마도 그리기 전에 정해 다른 색으로 깜빡이지 않는다.
 */
export async function prepareOpening(bridge: Pick<DesktopBridge, 'opening'> | undefined, code: Promise<void>, patienceMs = PATIENCE_MS): Promise<Opening> {
  const [opening] = await Promise.all([withinPatience(bridge?.opening?.(), patienceMs), code]);
  if (opening.snapshot) applyAppearance(readAppearance(opening.snapshot.preferences));
  return opening;
}

async function withinPatience(data: Promise<Opening> | undefined, patienceMs: number): Promise<Opening> {
  if (!data) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Opening>((resolve) => { timer = setTimeout(() => resolve({}), patienceMs); });
  try {
    return await Promise.race([data, late]);
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}
