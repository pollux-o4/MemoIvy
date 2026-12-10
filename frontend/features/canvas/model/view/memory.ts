import { MAX_ZOOM, MIN_ZOOM, type View } from '../motion';

const KEY = 'memoivy:canvas-views';
/** 최상위 범위의 저장 이름. 메모 ID와 겹치지 않는다. */
const ROOT = '';

type ViewStorage = Pick<Storage, 'getItem' | 'setItem'>;

function isView(value: unknown): value is View {
  const { x, y, zoom } = (value ?? {}) as Partial<View>;
  return Number.isFinite(x) && Number.isFinite(y) && typeof zoom === 'number' && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM;
}

/** 범위(최상위·프로젝트)마다 마지막으로 보던 화면. 저장소를 못 쓰면 메모리에만 남는다. */
export class ViewMemory {
  private readonly storage: () => ViewStorage;
  private readonly views: Map<string, View>;

  constructor(storage: () => ViewStorage) {
    this.storage = storage;
    this.views = this.load();
  }

  get(scope: string | null): View | undefined { return this.views.get(scope ?? ROOT); }

  put(scope: string | null, view: View): void {
    const before = this.get(scope);
    if (before && before.x === view.x && before.y === view.y && before.zoom === view.zoom) return;
    this.views.set(scope ?? ROOT, view);
    this.save();
  }

  forget(scope: string | null): void {
    if (this.views.delete(scope ?? ROOT)) this.save();
  }

  /** 지워진 프로젝트의 화면을 걷어 낸다. */
  keepOnly(scopes: Iterable<string>): void {
    const alive = new Set(scopes).add(ROOT);
    const gone = [...this.views.keys()].filter((scope) => !alive.has(scope));
    for (const scope of gone) this.views.delete(scope);
    if (gone.length) this.save();
  }

  private load(): Map<string, View> {
    try {
      const saved: unknown = JSON.parse(this.storage().getItem(KEY) ?? '{}');
      return new Map(Object.entries(saved ?? {}).filter((entry): entry is [string, View] => isView(entry[1])));
    } catch { return new Map(); }
  }

  private save(): void {
    try { this.storage().setItem(KEY, JSON.stringify(Object.fromEntries(this.views))); } catch { /* 이번 실행 동안은 메모리로 이어 간다 */ }
  }
}
