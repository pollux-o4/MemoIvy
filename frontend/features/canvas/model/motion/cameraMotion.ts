import { Spring } from './physics';
import { type Camera, cameraOf, viewOf } from './geometry';

/**
 * 카메라 감각 SSoT: 모든 카메라 움직임은 같은 스프링을 쓰고 반응 시간(주기, 초)만 고른다.
 * glide는 휠 칸·버튼처럼 이산 입력을 미끄러지듯 잇고, follow는 터치패드처럼 손가락 직접 조작을 지연 없이 따른다.
 */
const CAMERA_FEEL = { glide: 0.34, follow: 0.1 } as const;
export type CameraFeel = keyof typeof CAMERA_FEEL;

export class CameraMotion {
  current: Camera;
  private springs: [Spring, Spring, Spring] | null = null;
  private readonly viewport: [number, number];

  constructor(viewport: [number, number]) {
    this.viewport = viewport;
    this.current = { x: 0, y: 0, zoom: 1 };
  }

  to(target: Camera, animated: boolean, feel: CameraFeel = 'glide'): void {
    if (!animated) {
      this.current = { ...target };
      this.springs = null;
      return;
    }
    const destination = cameraValues(target, this.viewport);
    if (this.springs) {
      this.springs.forEach((spring, i) => { spring.target = destination[i]; spring.tune(CAMERA_FEEL[feel], 1); });
      return;
    }
    const origin = cameraValues(this.current, this.viewport);
    this.springs = destination.map((value, i) =>
      new Spring(origin[i], value, CAMERA_FEEL[feel], 1, i === 0 ? 0.0004 : 0.08),
    ) as [Spring, Spring, Spring];
  }

  tick(elapsed: number): Camera {
    if (!this.springs) return this.current;
    for (const spring of this.springs) spring.advance(elapsed);
    const [logZoom, x, y] = this.springs.map((spring) => spring.value);
    this.current = cameraOf({ x, y, zoom: Math.exp(logZoom) }, this.viewport);
    if (this.springs.every((spring) => spring.settled())) this.springs = null;
    return this.current;
  }

  get settled(): boolean { return this.springs === null; }

  /** 진행 중이면 도착 예정 카메라, 아니면 현재 카메라. 연속 입력은 여기서 이어 붙인다(GTK motion_target). */
  get target(): Camera {
    if (!this.springs) return this.current;
    const [logZoom, x, y] = this.springs.map((spring) => spring.target);
    return cameraOf({ x, y, zoom: Math.exp(logZoom) }, this.viewport);
  }
}

function cameraValues(camera: Camera, viewport: [number, number]): [number, number, number] {
  const { x, y, zoom } = viewOf(camera, viewport);
  return [Math.log(zoom), x, y];
}
