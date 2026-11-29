// 面の 材料: ランダムな 輪 → しるしの 候補 → 手筋で 解ける まま しるしを 抜く。
import { geoOf, humanSolve, puzOf, type Geo } from '../src/logic.ts';

/** 領域（面の 集まり）の ふちが 1 本の 輪に なるように ふくらませる。辺の 0/1 を 返す。 */
export function randomLoop(n: number, rnd: () => number, minFrac: number): Uint8Array | null {
  const g = geoOf(n);
  const m = n - 1;
  const F = new Uint8Array(m * m);
  F[Math.floor(rnd() * m * m)] = 1;
  const f = (r: number, c: number): number => (r < 0 || c < 0 || r >= m || c >= m ? 0 : F[r * m + c]!);
  const boundary = (): Uint8Array | null => {
    const on = new Uint8Array(g.E);
    for (let r = 0; r < n; r++) for (let c = 0; c < m; c++) on[r * m + c] = f(r - 1, c) !== f(r, c) ? 1 : 0;
    for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) on[g.nH + r * n + c] = f(r, c - 1) !== f(r, c) ? 1 : 0;
    const deg = new Uint8Array(g.N);
    const par = Array.from({ length: g.N }, (_, i) => i);
    const find = (x: number): number => {
      while (par[x] !== x) x = par[x] = par[par[x]!]!;
      return x;
    };
    for (let e = 0; e < g.E; e++)
      if (on[e]) {
        deg[g.a[e]!]!++;
        deg[g.b[e]!]!++;
        par[find(g.a[e]!)] = find(g.b[e]!);
      }
    let root = -1;
    for (let i = 0; i < g.N; i++) {
      if (deg[i]! > 2) return null;
      if (deg[i]) {
        const r = find(i);
        if (root < 0) root = r;
        else if (root !== r) return null;
      }
    }
    return on;
  };
  const len = (on: Uint8Array): number => on.reduce((s, v) => s + v, 0);
  let cur = boundary()!;
  let curLen = len(cur);
  for (let step = 0; step < 900; step++) {
    const k = Math.floor(rnd() * m * m);
    F[k]! ^= 1;
    const b = boundary();
    if (b && len(b) > 0 && (len(b) >= curLen || rnd() < 0.08)) {
      cur = b;
      curLen = len(b);
    } else F[k]! ^= 1;
  }
  return curLen >= minFrac * g.N ? cur : null;
}

export interface Cands {
  b: number[];
  w: number[];
  x: number[];
  f: number[];
  m: number[];
}
export function candidates(n: number, loop: Uint8Array): Cands {
  const g: Geo = geoOf(n);
  const on = (e: number): number => (e >= 0 && loop[e] ? 1 : 0);
  const out: Cands = { b: [], w: [], x: [], f: [], m: [] };
  for (let i = 0; i < g.N; i++) {
    const [L, R, U, D] = [0, 1, 2, 3].map((d) => on(g.ed[i * 4 + d]!)) as [number, number, number, number];
    const deg = L + R + U + D;
    if (deg === 0) {
      out.x.push(i);
      continue;
    }
    out.f.push(i);
    const straight = (L && R) || (U && D);
    if (!straight) {
      out.m.push(i);
      if ([L, R, U, D].every((v, d) => !v || on(g.bey[i * 4 + d]!))) out.b.push(i);
    } else {
      const ds = L && R ? [0, 1] : [2, 3];
      if (ds.some((d) => !on(g.bey[i * 4 + d]!))) out.w.push(i);
    }
  }
  return out;
}

export function shuffle<T>(a: T[], rnd: () => number): T[] {
  for (let k = a.length - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [a[k], a[j]] = [a[j]!, a[k]!];
  }
  return a;
}

export interface GenOpts {
  n: number;
  kinds: string; // 使える しるし
  allow: number; // 使える 手筋
  minLoop: number;
  target: number; // しるしの 数の めやす
  newKind?: string; // このワールドで あたらしい しるし（最低 1 つは 残す）
  keepFish?: number; // さかな・まがり の 最大数
}
export interface Gen {
  cells: string;
  sol: string;
}
export function genOne(rnd: () => number, o: GenOpts): Gen | null {
  const loop = randomLoop(o.n, rnd, o.minLoop);
  if (!loop) return null;
  const c = candidates(o.n, loop);
  const g = geoOf(o.n);
  const cells = new Array<string>(g.N).fill('.');
  for (const k of o.kinds) {
    if (k === '.') continue;
    let list = c[k as keyof Cands];
    // さかな・まがりは 全部 入れると 多すぎるので 半分から
    if ((k === 'f' || k === 'm') && list.length > 0) list = shuffle(list.slice(), rnd).slice(0, Math.max(3, Math.ceil(list.length * 0.4)));
    for (const i of list) if (cells[i] === '.') cells[i] = k;
  }
  const solved = (cs: string[]): boolean => humanSolve(puzOf({ n: o.n, cells: cs.join('') }), o.allow).solved;
  if (!solved(cells)) return null;
  const pos = cells.map((_, i) => i).filter((i) => cells[i] !== '.');
  // あたらしい しるしは 最後に 抜く
  const order = shuffle(pos.filter((i) => cells[i] !== o.newKind), rnd).concat(shuffle(pos.filter((i) => cells[i] === o.newKind), rnd));
  let count = pos.length;
  const newCount = (): number => cells.filter((k) => k === o.newKind).length;
  for (const i of order) {
    if (count <= o.target) break;
    const k = cells[i]!;
    if (o.newKind && k === o.newKind && newCount() <= 1) continue;
    cells[i] = '.';
    if (solved(cells)) count--;
    else cells[i] = k;
  }
  let sol = '';
  for (let e = 0; e < g.E; e++) sol += loop[e] ? '1' : '0';
  return { cells: cells.join(''), sol };
}
