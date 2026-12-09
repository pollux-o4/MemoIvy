import { expect, test } from 'vitest';
import { createTouchpadFrame, MAX_PAN_PER_FRAME, MAX_ZOOM_LOG_PER_FRAME, PAN_GAIN, panCurve } from './touchpad';

test('a frame merges pinch zooms in log space and caps the per-frame zoom rate', () => {
  const frame = createTouchpadFrame();
  frame.add({ kind: 'zoom', factor: 1.02, source: 'continuous' }, [10, 20]);
  frame.add({ kind: 'zoom', factor: 1.03, source: 'continuous' }, [30, 40]);
  expect(frame.take()).toEqual({ zoom: { factor: expect.closeTo(1.02 * 1.03, 6), point: [30, 40] } });
  frame.add({ kind: 'zoom', factor: 50, source: 'continuous' }, [0, 0]);
  expect(frame.take().zoom?.factor).toBeCloseTo(Math.exp(MAX_ZOOM_LOG_PER_FRAME), 6);
  expect(frame.take()).toEqual({});
});

test('a frame sums touchpad pans and caps a coasting spike per frame', () => {
  const frame = createTouchpadFrame();
  frame.add({ kind: 'pan', delta: [3, 4], source: 'continuous' }, [0, 0]);
  frame.add({ kind: 'pan', delta: [1, -2], source: 'continuous' }, [0, 0]);
  expect(frame.take()).toEqual({ pan: [4 * PAN_GAIN, 2 * PAN_GAIN] });
  frame.add({ kind: 'pan', delta: [0, 1000], source: 'continuous' }, [0, 0]); // 관성 끝 튐
  expect(frame.take().pan).toEqual([0, MAX_PAN_PER_FRAME]);
});

test('pan speed curve keeps slow moves 1:1 and damps OS acceleration on fast moves', () => {
  expect(panCurve([3, -4])).toEqual([3 * PAN_GAIN, -4 * PAN_GAIN]); // 문턱 아래: 일정 배율(선형)
  const fast = panCurve([0, 60]);
  expect(fast[1]).toBeLessThan(60 * 0.6); // 빠른 이동은 가속분을 덜어 낸다
  const faster = panCurve([0, 70]);
  expect(faster[1]).toBeGreaterThan(fast[1]); // 단조 증가: 더 빨리 움직이면 여전히 더 간다
  const diagonal = panCurve([30, 40]);
  expect(diagonal[1] / diagonal[0]).toBeCloseTo(40 / 30, 6); // 방향 유지
});
