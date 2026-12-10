export type Camera = { x: number; y: number; zoom: number };
export type Rect = { x: number; y: number; w: number; h: number };
/** 화면 한가운데의 보드 좌표와 배율. 창 크기와 무관해 저장·복원의 기준이 된다. */
export type View = { x: number; y: number; zoom: number };

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 1.25;
const FIT_PADDING = 72;
const AUTOPAN_EDGE = 36;
const AUTOPAN_SPEED = 900;

export function fitting(bounds: Rect, viewport: [number, number], padding = FIT_PADDING): Camera {
  const width = Math.max(viewport[0] - padding * 2, 1);
  const height = Math.max(viewport[1] - padding * 2, 1);
  const zoom = Math.min(width / Math.max(bounds.w, 1), height / Math.max(bounds.h, 1), 1);
  const clamped = Math.max(MIN_ZOOM, Math.min(zoom, 1));
  return centeredOn(bounds, viewport, clamped);
}

export function cameraOf(view: View, viewport: [number, number]): Camera {
  return { x: view.x - viewport[0] / view.zoom / 2, y: view.y - viewport[1] / view.zoom / 2, zoom: view.zoom };
}

export function viewOf(camera: Camera, viewport: [number, number]): View {
  return { x: camera.x + viewport[0] / camera.zoom / 2, y: camera.y + viewport[1] / camera.zoom / 2, zoom: camera.zoom };
}

export function centeredOn(bounds: Rect, viewport: [number, number], zoom: number): Camera {
  return cameraOf({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2, zoom }, viewport);
}

/** 사용자가 구분하지 못할 만큼(화면 1px·배율 0.1%) 같은 카메라인지. */
export function sameCamera(a: Camera, b: Camera): boolean {
  return Math.abs(a.x - b.x) * a.zoom < 1 && Math.abs(a.y - b.y) * a.zoom < 1 && Math.abs(a.zoom / b.zoom - 1) < 0.001;
}

function seesAny(camera: Camera, rects: Rect[], viewport: [number, number]): boolean {
  const right = camera.x + viewport[0] / camera.zoom;
  const bottom = camera.y + viewport[1] / camera.zoom;
  return rects.some((rect) => rect.x < right && rect.x + rect.w > camera.x && rect.y < bottom && rect.y + rect.h > camera.y);
}

export function bounds(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let { x: left, y: top, w, h } = rects[0];
  let right = left + w;
  let bottom = top + h;
  for (const rect of rects.slice(1)) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.w);
    bottom = Math.max(bottom, rect.y + rect.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** 카드 전체가 들어오는 카메라. 카드가 없으면 null. */
export function fitAll(rects: Rect[], viewport: [number, number]): Camera | null {
  const area = bounds(rects);
  return area && fitting(area, viewport);
}

/** 캔버스를 열 때의 카메라: 기억한 화면을 잇되 카드가 하나도 안 보이면 전체를 맞춘다. 카드가 없으면 null(움직이지 않는다). */
export function openingCamera(rects: Rect[], viewport: [number, number], saved?: View): Camera | null {
  const restored = saved && cameraOf(saved, viewport);
  return restored && seesAny(restored, rects, viewport) ? restored : fitAll(rects, viewport);
}

/** 화면 거리만큼 이동한다(GTK Camera::panned). */
export function panned(camera: Camera, [dx, dy]: [number, number]): Camera {
  return { ...camera, x: camera.x + dx / camera.zoom, y: camera.y + dy / camera.zoom };
}

/** 연속 휠로 이동 목표가 현재 화면보다 너무 앞서 나가지 않게 화면 기준 maxLead(px) 안으로 줄인다. */
export function limitLead(current: Camera, target: Camera, maxLead: number): Camera {
  const dx = (target.x - current.x) * current.zoom; const dy = (target.y - current.y) * current.zoom;
  const lead = Math.hypot(dx, dy);
  if (lead <= maxLead) return target;
  const ratio = maxLead / lead;
  return { ...target, x: current.x + (target.x - current.x) * ratio, y: current.y + (target.y - current.y) * ratio };
}

export function zoomAt(camera: Camera, screen: [number, number], zoom: number): Camera {
  const clamped = Math.max(MIN_ZOOM, Math.min(zoom, MAX_ZOOM));
  if (clamped === camera.zoom) return camera;
  const worldX = screen[0] / camera.zoom + camera.x;
  const worldY = screen[1] / camera.zoom + camera.y;
  return { x: worldX - screen[0] / clamped, y: worldY - screen[1] / clamped, zoom: clamped };
}

export function autopan(screen: [number, number], viewport: [number, number], elapsed: number): [number, number] {
  const axis = (position: number, size: number): number => {
    if (position < AUTOPAN_EDGE) return -Math.min((AUTOPAN_EDGE - position) / AUTOPAN_EDGE, 1);
    if (position > size - AUTOPAN_EDGE) return Math.min((position - size + AUTOPAN_EDGE) / AUTOPAN_EDGE, 1);
    return 0;
  };
  const step = AUTOPAN_SPEED * Math.min(elapsed, 0.05);
  return [axis(screen[0], viewport[0]) * step, axis(screen[1], viewport[1]) * step];
}

