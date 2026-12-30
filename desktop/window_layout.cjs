'use strict';
// 메모 창 배치 SSoT(Repository): 메모마다 자리·크기·고정 여부를 하나로 기억한다. 고정은 이 값의 한 속성일 뿐 따로 자리를 갖지 않는다(NOTE-001).
// 화면 구성에 묶인 기기별 상태라 메모 데이터(엔진)가 아니라 앱 프로필 폴더에 둔다.

const defaultFs = require('node:fs');

/** 창을 다시 잡아 옮길 수 있으려면 화면 안에 남아야 하는 제목 줄 크기. */
const GRIP = { width: 64, height: 48 };

const isBounds = (b) => Boolean(b) && ['x', 'y', 'width', 'height'].every((name) => Number.isInteger(b[name])) && b.width > 0 && b.height > 0;

function createWindowLayout({ file, fs = defaultFs }) {
  const entries = new Map();
  try {
    for (const [key, entry] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) {
      if (isBounds(entry?.bounds)) entries.set(key, { bounds: entry.bounds, pinned: entry.pinned === true, open: entry.open === true });
    }
  } catch { /* 처음 실행이거나 읽을 수 없는 파일이면 기억 없이 시작한다. */ }

  /** 쓰는 도중 꺼져도 이전 내용이 남도록 새 파일을 바꿔 넣는다. 배치를 못 남겨도 메모 사용은 막지 않는다. */
  function save() {
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(Object.fromEntries(entries)));
      fs.renameSync(`${file}.tmp`, file);
    } catch (error) { console.error('Could not save the window layout:', error.message); }
  }

  return {
    get: (key) => entries.get(key),
    changed(key, { bounds, pinned }) {
      if (!isBounds(bounds)) return;
      const entry = { bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, pinned: pinned === true, open: true };
      if (JSON.stringify(entries.get(key)) === JSON.stringify(entry)) return;
      entries.set(key, entry);
      save();
    },
    /** 사용자가 닫은 창. 자리는 남기되 다음 실행 때 저절로 열지 않는다. */
    closed(key) {
      const entry = entries.get(key);
      if (!entry?.open) return;
      entries.set(key, { ...entry, open: false });
      save();
    },
    /** 남아 있는 메모만 기억한다. */
    prune(liveKeys) {
      const stale = [...entries.keys()].filter((key) => !liveKeys.has(key));
      if (stale.length === 0) return;
      for (const key of stale) entries.delete(key);
      save();
    },
    /** 고정한 채 앱이 끝난 창. 다음 실행 때 다시 연다. */
    pinnedOpenKeys: () => [...entries].filter(([, entry]) => entry.pinned && entry.open).map(([key]) => key),
  };
}

/** 모니터 구성이 바뀌어 제목 줄을 잡을 수 없는 자리면 가장 가까운 화면 안으로 옮긴다. 잡을 수 있으면 그대로 둔다. */
function reachable(bounds, displays) {
  const areas = displays.map((display) => display.workArea);
  const overlap = (start, size, areaStart, areaSize) => Math.min(start + size, areaStart + areaSize) - Math.max(start, areaStart);
  if (areas.length === 0 || areas.some((a) => overlap(bounds.x, bounds.width, a.x, a.width) >= GRIP.width && overlap(bounds.y, GRIP.height, a.y, a.height) >= GRIP.height / 2)) return bounds;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const inside = areas.map((a) => ({ ...bounds, x: clamp(bounds.x, a.x, Math.max(a.x, a.x + a.width - bounds.width)), y: clamp(bounds.y, a.y, Math.max(a.y, a.y + a.height - bounds.height)) }));
  const moved = (b) => Math.hypot(b.x - bounds.x, b.y - bounds.y);
  return inside.reduce((best, next) => (moved(next) < moved(best) ? next : best));
}

module.exports = { createWindowLayout, reachable };
