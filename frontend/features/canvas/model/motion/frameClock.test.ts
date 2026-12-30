import { describe, expect, it } from 'vitest';
import { keepRecent, type PointerSample, releaseVelocity } from '../drag';
import { Coast } from './physics';
import { FrameClock } from './frameClock';

// 검증: CANVAS-002. 끌던 화면을 놓는 순간의 프레임별 이동을 가상 시각으로 잰다.
const SPEED = 1; // px/ms
function release(hz: number, pause = 0) {
  const interval = 1000 / hz;
  let samples: PointerSample[] = [];
  for (let i = 0; i < 12; i += 1) samples = keepRecent(samples, { x: i * interval * SPEED, y: 0, at: i * interval });
  const last = samples[samples.length - 1].at;
  const velocity = releaseVelocity(samples, last + pause + 1);
  let coast = velocity && Coast.start(velocity);
  const clock = new FrameClock();
  clock.resume(last);
  const steps: number[] = [];
  for (let now = last + pause + interval; coast; now += interval) {
    const { next, delta } = coast.advance(clock.tick(now));
    steps.push(delta[0]);
    coast = next;
  }
  return { steps, dragStep: interval * SPEED };
}

describe('화면을 끌다 놓기', () => {
  it.each([60, 120, 144])('Given %iHz 화면을 끄는 중 When 놓음 Then 멈칫하는 프레임 없이 서서히 느려진다', (hz) => {
    const { steps, dragStep } = release(hz);
    expect(steps[0]).toBeGreaterThan(dragStep * 0.8);
    for (const [i, step] of steps.entries()) expect(step).toBeLessThanOrEqual(i ? steps[i - 1] : dragStep);
  });
  it('Given 끌다가 멈춰 있음 When 놓음 Then 화면이 혼자 미끄러지지 않는다', () => {
    expect(release(60, 200).steps).toEqual([]);
  });
  it('Given 쉬던 화면 When 새 움직임이 시작됨 Then 쉰 시간만큼 건너뛰지 않는다', () => {
    const clock = new FrameClock();
    clock.tick(0); clock.stop();
    expect(clock.tick(5000)).toBe(0);
    expect(clock.tick(5010)).toBeCloseTo(0.01);
    expect(clock.tick(9000)).toBe(0.05);
  });
});
