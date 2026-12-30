'use strict';
// 터치패드 관성: XWayland 창에는 손가락을 뗐다는 신호가 오지 않아 Chromium이 스크롤을 뚝 멈춘다.
// 메모 창도 네이티브 Wayland 창과 똑같이 미끄러지도록, 터치패드 입력이 빠른 채로 끊기면 남은 속도를 줄여 가며 이어 준다.

/** 페이지 안에서 실행한다. 바깥 변수를 쓰지 않는다. */
/* global window, document, Element, performance, getComputedStyle, requestAnimationFrame, cancelAnimationFrame */
function installInertia() {
  const LIFT_MS = 34; // 터치패드는 7~17ms마다 알린다. 두 번 거르면 뗀 것으로 본다
  const SAMPLE_MS = 60;
  const MIN_SPEED = 0.3; // px/ms. 이보다 느리게 멈추면 사용자가 멈춘 것이다
  const NOTCH = 120; // 마우스 휠 한 칸. 휠에는 관성을 붙이지 않는다
  const EASE = 1.3; // 네이티브 Wayland 실측 감속 곡선
  const BLEND_MS = 120; // 직전 입력의 부드러운 스크롤이 끝나는 시간. 겹쳐 빨라지지 않게 그동안 서서히 넘겨받는다
  let samples = [];
  let lift;
  let frame;
  const stop = () => { clearTimeout(lift); cancelAnimationFrame(frame); samples = []; };
  const scrollerOf = (node) => {
    for (let el = node instanceof Element ? node : document.documentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight && (el === document.scrollingElement || /auto|scroll/.test(getComputedStyle(el).overflowY))) return el;
    }
    return undefined;
  };
  const glide = (target) => {
    const span = samples.at(-1).at - samples[0].at;
    const speed = samples.slice(1).reduce((sum, sample) => sum + sample.delta, 0) / span;
    const scroller = scrollerOf(target);
    if (!scroller || samples.length < 4 || span <= 0 || !(Math.abs(speed) > MIN_SPEED)) return;
    const duration = Math.min(1500, 660 * Math.sqrt(Math.abs(speed)));
    const distance = (speed * duration) / (EASE + 1);
    const start = performance.now();
    let passed = 0;
    let owed = 0;
    const step = (now) => {
      const progress = Math.min(1, Math.max(0, now - start) / duration);
      const next = distance * (1 - (1 - progress) ** (EASE + 1));
      owed += (next - passed) * Math.min(1, Math.max(0, now - start) / BLEND_MS);
      passed = next;
      const whole = Math.trunc(owed);
      owed -= whole;
      scroller.scrollBy(0, whole);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  window.addEventListener('wheel', (event) => {
    cancelAnimationFrame(frame);
    clearTimeout(lift);
    if (event.ctrlKey || event.deltaMode !== 0 || event.deltaY % NOTCH === 0) { samples = []; return; }
    const at = event.timeStamp;
    samples = [...samples.filter((sample) => at - sample.at < SAMPLE_MS), { at, delta: event.deltaY }];
    lift = setTimeout(() => glide(event.target), LIFT_MS);
  }, { passive: true, capture: true });
  for (const type of ['pointerdown', 'keydown', 'blur']) window.addEventListener(type, stop, true);
}

/** 불러올 때마다 다시 붙인다(새로고침 포함). */
function addTouchpadInertia(contents) {
  contents.on('dom-ready', () => { void contents.executeJavaScript(`(${installInertia})()`).catch(() => undefined); });
}

module.exports = { addTouchpadInertia };
