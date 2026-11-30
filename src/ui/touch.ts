// タッチの 判定（画面に 依存しない 純粋な 部分）。game.ts と 測定（scripts/touch-sim.mjs）が 同じ ものを 使う。
//   なぞる: 指が 点（マスの 中心）の まわりに 入る たびに、前の 点と つながって いれば 線を ひく（消す）。
//   タップ: 動きが TAP_PX 以内で 線を ひいて いなければ、触って いる あいだの 重心に 一番 近い 辺を 切りかえる。
// ?naive を つけると 最初の 素朴な 方式（NMM-2 の「前」）、?old を つけると NMM-2 の 方式（NMM-7 の「前」）。
const q = typeof location === 'undefined' ? '' : location.search;
export const MODE: 'naive' | 'old' | 'new' = /[?&]naive\b/.test(q) ? 'naive' : /[?&]old\b/.test(q) ? 'old' : 'new';

export interface Tune {
  DRAG_PX: number; // これ以上 動いたら ドラッグ（それまでは 線を ひかない）
  TAP_PX: number; // 線を ひかずに これ以内なら タップ
  ZONE: number; // 点の まわり（マス単位）に 入ったら その 点に いる
  EDGE_NEAR: number; // タップ位置から 辺（線分）までの 距離（マス単位）の 上限
  EDGE_DEAD: number; // 一番 近い 辺と 2 番目の 差が これ未満なら えらばない
  SEG: boolean; // true: 辺を 線分で はかる（辺の はしに 近い 側へ ずれても 辺と みなす） false: 辺の まんなかからの 距離
  DOM: number; // 0 より 大きいと「方向方式」: 今の 点から この 距離（マス単位）以上 はなれたら、はなれた 向き（縦横の 大きい ほう）の となりの 点へ すすむ（横ぶれに 強い）
  STAY: boolean; // true: 隣でない 点に 入っても 今の 点を 変えない（取りこぼしで 余計な 線を ひかない）
}
export const TUNES: Record<string, Tune> = {
  naive: { DRAG_PX: 0, TAP_PX: 7, ZONE: 0.5, EDGE_NEAR: 0.5, EDGE_DEAD: 0, SEG: false, DOM: 0, STAY: false },
  old: { DRAG_PX: 7, TAP_PX: 26, ZONE: 0.4, EDGE_NEAR: 0.4, EDGE_DEAD: 0.05, SEG: false, DOM: 0, STAY: false },
  new: { DRAG_PX: 10, TAP_PX: 26, ZONE: 0.46, EDGE_NEAR: 0.5, EDGE_DEAD: 0.05, SEG: false, DOM: 0.58, STAY: true },
};

export interface Env {
  t: number; // 1 マスの px
  n: number; // 盤の 大きさ
  edgeBetween(a: number, b: number): number; // 隣り合う 2 点の 辺（なければ -1）
  get(e: number): number; // 辺の 今の 状態（0 なし / 1 線 / 2 ×）
  /** 辺を v に する（1 = 線を ひく、0 = 消す）。変えたら 呼ばれる */
  set(e: number, v: 0 | 1): void;
  tune?: Tune;
}

export function nodeAt(x: number, y: number, t: number, n: number, zone: number): number {
  const c = Math.floor(x / t);
  const r = Math.floor(y / t);
  if (c < 0 || r < 0 || c >= n || r >= n) return -1;
  const dx = Math.abs(x - (c + 0.5) * t);
  const dy = Math.abs(y - (r + 0.5) * t);
  return dx <= zone * t && dy <= zone * t ? r * n + c : -1;
}

/** 点(x,y) に いちばん 近い 辺。えらべない（遠い・同じくらい 近い 辺が 2 本）ときは -1 */
export function pickEdge(x: number, y: number, env: Env, tune: Tune): number {
  const { t, n } = env;
  const u = x / t - 0.5; // 点が 整数に なる マス単位
  const v = y / t - 0.5;
  let best = -1;
  let bd = 9;
  let sd = 9;
  const c0 = Math.floor(u);
  const r0 = Math.floor(v);
  const consider = (a: number, b: number, x1: number, y1: number, x2: number, y2: number): void => {
    const e = env.edgeBetween(a, b);
    if (e < 0) return;
    let d: number;
    if (tune.SEG) {
      const dx = Math.max(x1 - u, 0, u - x2);
      const dy = Math.max(y1 - v, 0, v - y2);
      d = Math.hypot(dx, dy);
    } else d = Math.hypot(u - (x1 + x2) / 2, v - (y1 + y2) / 2);
    if (d < bd) {
      sd = bd;
      bd = d;
      best = e;
    } else if (d < sd) sd = d;
  };
  for (let dr = -1; dr <= 2; dr++)
    for (let dc = -1; dc <= 2; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || c < 0 || r >= n || c >= n) continue;
      if (c + 1 < n) consider(r * n + c, r * n + c + 1, c, r, c + 1, r);
      if (r + 1 < n) consider(r * n + c, (r + 1) * n + c, c, r, c, r + 1);
    }
  if (best < 0 || bd > tune.EDGE_NEAR) return -1;
  if (sd - bd < tune.EDGE_DEAD) return -1;
  return best;
}

/** 指 1 本ぶんの 動き。 */
export class Stroke {
  changed = false;
  private cur: number;
  private mode: 'draw' | 'erase' | null = null;
  private px: number;
  private py: number;
  private sx: number;
  private sy: number;
  private cnt = 1;
  private far = 0;
  private x0: number;
  private y0: number;
  private tune: Tune;
  private env: Env;
  constructor(env: Env, x: number, y: number) {
    this.env = env;
    this.tune = env.tune ?? TUNES[MODE]!;
    this.x0 = this.px = this.sx = x;
    this.y0 = this.py = this.sy = y;
    this.cur = nodeAt(x, y, env.t, env.n, 0.5);
  }
  private apply(node: number): void {
    const e = this.cur >= 0 ? this.env.edgeBetween(this.cur, node) : -1;
    if (e < 0) return;
    this.cur = node;
    if (this.mode === null) this.mode = this.env.get(e) === 1 ? 'erase' : 'draw';
    const want = this.mode === 'draw' ? 1 : 0;
    if (this.env.get(e) === want) return;
    this.changed = true;
    this.env.set(e, want);
  }
  private to(x: number, y: number): void {
    const { t, n } = this.env;
    if (this.tune.DOM > 0) {
      for (let k = 0; k < 3 && this.cur >= 0; k++) {
        const dx = x - ((this.cur % n) + 0.5) * t;
        const dy = y - (Math.floor(this.cur / n) + 0.5) * t;
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        if (Math.max(ax, ay) < this.tune.DOM * t) return;
        const node = ax >= ay ? ((this.cur % n) + Math.sign(dx) < 0 || (this.cur % n) + Math.sign(dx) >= n ? -1 : this.cur + Math.sign(dx)) : ((Math.floor(this.cur / n) + Math.sign(dy)) < 0 || Math.floor(this.cur / n) + Math.sign(dy) >= n ? -1 : this.cur + Math.sign(dy) * n);
        if (node < 0) return;
        this.apply(node);
      }
      return;
    }
    const node = nodeAt(x, y, t, n, this.tune.ZONE);
    if (node < 0 || node === this.cur) return;
    if (this.cur < 0 || this.env.edgeBetween(this.cur, node) < 0) {
      if (!this.tune.STAY || this.cur < 0) this.cur = node;
      return;
    }
    this.apply(node);
  }
  move(x: number, y: number): void {
    this.sx += x;
    this.sy += y;
    this.cnt++;
    this.far = Math.max(this.far, Math.hypot(x - this.x0, y - this.y0));
    if (this.far > this.tune.DRAG_PX) {
      const dist = Math.hypot(x - this.px, y - this.py);
      const steps = Math.max(1, Math.ceil(dist / (this.env.t * 0.2)));
      for (let k = 1; k <= steps; k++) this.to(this.px + ((x - this.px) * k) / steps, this.py + ((y - this.py) * k) / steps);
    }
    this.px = x;
    this.py = y;
  }
  /** 指を はなす。タップなら 切りかえる 辺、そうでなければ -1 */
  up(x: number, y: number): number {
    this.move(x, y);
    if (this.changed || this.far > this.tune.TAP_PX) return -1;
    const naive = this.tune === TUNES.naive;
    return naive ? pickEdge(x, y, this.env, this.tune) : pickEdge(this.sx / this.cnt, this.sy / this.cnt, this.env, this.tune);
  }
}
