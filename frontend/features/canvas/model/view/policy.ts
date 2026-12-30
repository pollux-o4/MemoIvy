import { bounds, type Camera, cameraOf, fitting, type Rect, type View, type Viewport, viewOf } from '../motion';

/** 카드 전체가 들어오는 카메라. 카드가 없으면 null. */
export function fitAll(cards: Rect[], viewport: Viewport): Camera | null {
  const area = bounds(cards);
  return area && fitting(area, viewport);
}

/** 사용자가 구분하지 못할 만큼(화면 1px·배율 0.1%) 같은 카메라인지. */
function sameCamera(a: Camera, b: Camera): boolean {
  return Math.abs(a.x - b.x) * a.zoom < 1 && Math.abs(a.y - b.y) * a.zoom < 1 && Math.abs(a.zoom / b.zoom - 1) < 0.001;
}

/** 전체 맞춤을 보고 있는지. 맞춤은 위치가 아니라 뜻이라 저장하지 않고, 카드·창이 바뀌면 다시 맞춘다. */
function isFit(camera: Camera, cards: Rect[], viewport: Viewport): boolean {
  const fit = fitAll(cards, viewport);
  return fit !== null && sameCamera(camera, fit);
}

const contains = (area: Rect, x: number, y: number) => x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h;
const center = (area: Rect): [number, number] => [area.x + area.w / 2, area.y + area.h / 2];

/** 알아볼 카드가 있는지: 카드 한가운데가 화면 안이거나, 크게 확대해 화면 한가운데가 카드 안이다. 가장자리만 걸친 카드는 세지 않는다. */
function seesCard(camera: Camera, cards: Rect[], viewport: Viewport): boolean {
  const area = { x: camera.x, y: camera.y, w: viewport[0] / camera.zoom, h: viewport[1] / camera.zoom };
  return cards.some((card) => contains(area, ...center(card)) || contains(card, ...center(area)));
}

/** 캔버스를 열 때의 카메라: 기억한 화면을 잇되 알아볼 카드가 없으면 전체를 맞춘다. 카드가 없으면 null(움직이지 않는다). */
export function openingCamera(cards: Rect[], viewport: Viewport, saved?: View): Camera | null {
  const restored = saved && cameraOf(saved, viewport);
  return restored && seesCard(restored, cards, viewport) ? restored : fitAll(cards, viewport);
}

/** 창 크기가 바뀐 뒤의 카메라: 전체 맞춤은 다시 맞추고, 그 밖에는 보던 중심을 지킨다. */
export function resizedCamera(camera: Camera, cards: Rect[], from: Viewport, to: Viewport): Camera {
  const fit = isFit(camera, cards, from) ? fitAll(cards, to) : null;
  return fit ?? cameraOf(viewOf(camera, from), to);
}

/** 다음에 이어 열 화면. 전체 맞춤이면 null이라 다음에 늘어난 카드까지 다시 맞춘다. */
export function viewToKeep(camera: Camera, cards: Rect[], viewport: Viewport): View | null {
  return isFit(camera, cards, viewport) ? null : viewOf(camera, viewport);
}
