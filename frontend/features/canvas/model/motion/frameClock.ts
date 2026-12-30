/** 창이 잠깐 멈춰도 한 프레임에 몰아 움직이지 않게 하는 경과 시간 상한(초). */
const MAX_ELAPSED = 0.05;

/** 모션 프레임 사이의 실제 경과 시간. 쉬는 동안의 시간은 세지 않는다. 시각은 모두 ms로 주입받는다. */
export class FrameClock {
  private last: number | null = null;

  /** 앞선 움직임이 마지막으로 그려진 시각부터 이어 잰다. 이미 도는 중이면 그대로 둔다. */
  resume(since: number): void { this.last ??= since; }

  tick(now: number): number {
    const elapsed = this.last === null ? 0 : Math.min(Math.max(now - this.last, 0) / 1000, MAX_ELAPSED);
    this.last = now;
    return elapsed;
  }

  stop(): void { this.last = null; }
}
