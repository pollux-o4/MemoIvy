import { type ComponentType, use } from 'react';

type Preloadable<P> = ComponentType<P> & { preload: () => Promise<void> };

/**
 * 코드를 따로 불러오는 화면(PERF-003). preload를 마친 화면은 첫 그리기부터 바로 나온다.
 * React.lazy는 이미 받은 코드도 한 번 멈췄다 그려 빈 화면이 끼므로 쓰지 않는다.
 */
export function preloadable<P extends object>(load: () => Promise<ComponentType<P>>): Preloadable<P> {
  let Ready: ComponentType<P> | undefined;
  let pending: Promise<void> | undefined;
  const preload = () => {
    // 실패한 요청은 남기지 않아 다음 시도에서 다시 받는다.
    pending ??= load().then((component) => { Ready = component; }, (error) => { pending = undefined; throw error; });
    return pending;
  };
  // biome-ignore lint/correctness/noComponentHookFactories: SCREENS가 모듈을 읽을 때 화면마다 한 번만 만든다. 그리는 중에 새로 만들지 않아 상태를 잃지 않는다.
  const Screen = (props: P) => {
    if (!Ready) use(preload());
    const Loaded = Ready as ComponentType<P>;
    return <Loaded {...props}/>;
  };
  return Object.assign(Screen, { preload });
}
