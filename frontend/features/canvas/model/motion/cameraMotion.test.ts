import { expect, test } from 'vitest';
import { CameraMotion } from './cameraMotion';

const travelled = (feel: 'glide' | 'follow', seconds: number) => {
  const motion = new CameraMotion([800, 600]);
  motion.to({ x: 100, y: 0, zoom: 1 }, true, feel);
  for (let t = 0; t < seconds; t += 1 / 60) motion.tick(1 / 60);
  return motion.current.x / 100;
};

test('follow feel tracks direct touch input crisply while glide keeps the wheel ease', () => {
  expect(travelled('follow', 0.08)).toBeGreaterThan(0.75); // 손가락 직접 조작: 80ms 안에 대부분 따라간다
  expect(travelled('glide', 0.08)).toBeLessThan(0.5); // 휠 칸: 미끄러지듯 이어진다
});

test('retargeting a running motion switches its feel', () => {
  const motion = new CameraMotion([800, 600]);
  motion.to({ x: 100, y: 0, zoom: 1 }, true, 'glide');
  motion.tick(1 / 60);
  motion.to({ x: 100, y: 0, zoom: 1 }, true, 'follow');
  for (let i = 0; i < 6; i += 1) motion.tick(1 / 60);
  expect(motion.current.x).toBeGreaterThan(80);
});
