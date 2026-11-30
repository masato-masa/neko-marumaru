// ねこのまるまる: ロジック（実装 A）。
// 盤は n×n の「マス」を点として、となりあう点を結ぶ「辺」を引いて 1 本の輪にする（ましゅ系）。
//   辺: 横 H(r,c) = r*(n-1)+c（(r,c)-(r,c+1)）、縦 V(r,c) = nH + r*n + c（(r,c)-(r+1,c)）。 nH = n*(n-1)
//   辺の状態: 0 = まだ、1 = 道、2 = ×（通らない）。 壁（盤の外）の辺は -1 で、通らない扱い。
//   マスの しるし: '.' なにも なし / 'b' くろだま / 'w' しろだま / 'x' いわ / 'f' さかな / 'm' まがりマス
// 解き方は 2 通り持つ。
//   ・exhaustive: 局所の窓（そのマスの 4 辺 +「となりの先の辺」）を ぜんぶ並べて絞る + 深さ優先（解の数・正解の確認）
//   ・human: 名前のついた「手筋」だけで 進む（ヒント・難しさ・ワールドごとの 必須性）
// 検算は scripts/audit.ts（実装 B）が まったく別のやり方で行う。

export interface LevelDef {
  id: string; // '3-2'
  n: number;
  cells: string; // n*n 文字
  sol: string; // 辺の数 E 文字の '0'/'1'
  use: number[]; // 人が 解くときに 使う 手筋
  hard: number;
  rate: number; // でたらめ成功率の log10（負）
}

export const E_OF = (n: number): number => 2 * n * (n - 1);

// ---------------------------------------------------------------- 幾何
export interface Geo {
  n: number;
  N: number;
  E: number;
  nH: number;
  nb: Int16Array; // [i*4+d] となりの マス（d: 0 左 1 右 2 上 3 下）
  ed: Int16Array; // [i*4+d] その向きの 辺
  bey: Int16Array; // [i*4+d] となりの マスから さらに おなじ向きの 辺
  a: Int16Array; // 辺の 端 1
  b: Int16Array; // 辺の 端 2
}
const geoCache = new Map<number, Geo>();
export function geoOf(n: number): Geo {
  let g = geoCache.get(n);
  if (g) return g;
  const N = n * n;
  const nH = n * (n - 1);
  const E = 2 * nH;
  const nb = new Int16Array(N * 4).fill(-1);
  const ed = new Int16Array(N * 4).fill(-1);
  const bey = new Int16Array(N * 4).fill(-1);
  const a = new Int16Array(E);
  const b = new Int16Array(E);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (c > 0) {
        nb[i * 4] = i - 1;
        ed[i * 4] = r * (n - 1) + c - 1;
      }
      if (c < n - 1) {
        nb[i * 4 + 1] = i + 1;
        ed[i * 4 + 1] = r * (n - 1) + c;
      }
      if (r > 0) {
        nb[i * 4 + 2] = i - n;
        ed[i * 4 + 2] = nH + (r - 1) * n + c;
      }
      if (r < n - 1) {
        nb[i * 4 + 3] = i + n;
        ed[i * 4 + 3] = nH + r * n + c;
      }
    }
  }
  for (let i = 0; i < N; i++)
    for (let d = 0; d < 4; d++) {
      const j = nb[i * 4 + d]!;
      if (j >= 0) bey[i * 4 + d] = ed[j * 4 + d]!;
    }
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n - 1; c++) {
      const e = r * (n - 1) + c;
      a[e] = r * n + c;
      b[e] = r * n + c + 1;
    }
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n; c++) {
      const e = nH + r * n + c;
      a[e] = r * n + c;
      b[e] = (r + 1) * n + c;
    }
  g = { n, N, E, nH, nb, ed, bey, a, b };
  geoCache.set(n, g);
  return g;
}

// ---------------------------------------------------------------- マスの 局所ルール
/** L R U D = そのマスの 4 辺（0/1）、bL bR bU bD = となりの さらに 先の 辺（無ければ 0）。 */
export function cellOk(kind: string, L: number, R: number, U: number, D: number, bL: number, bR: number, bU: number, bD: number): boolean {
  const deg = L + R + U + D;
  switch (kind) {
    case 'x':
      return deg === 0;
    case 'f':
      return deg === 2;
    case 'm':
      return L + R === 1 && U + D === 1;
    case 'b':
      return L + R === 1 && U + D === 1 && (!L || !!bL) && (!R || !!bR) && (!U || !!bU) && (!D || !!bD);
    case 'w':
      return deg === 2 && ((!!L && !!R && (!bL || !bR)) || (!!U && !!D && (!bU || !bD)));
    default:
      return deg === 0 || deg === 2;
  }
}
/** となりの 先を 見ない 局所の ルール（でたらめ成功率で つかう）。 */
export const cellOkLocal = (kind: string, L: number, R: number, U: number, D: number): boolean => cellOk(kind, L, R, U, D, 1, 1, 1, 1) || (kind === 'w' && cellOk(kind, L, R, U, D, 0, 0, 0, 0));

export const isReq = (k: string): boolean => k === 'b' || k === 'w' || k === 'f' || k === 'm';

interface Cons {
  vars: number[];
  pats: number[];
}
export interface Puz {
  n: number;
  g: Geo;
  cells: string;
  req: Uint8Array;
  cons: Cons[];
  varCons: number[][];
}
const puzCache = new Map<string, Puz>();
export function puzOf(l: { n: number; cells: string }): Puz {
  const key = `${l.n}:${l.cells}`;
  const hit = puzCache.get(key);
  if (hit) return hit;
  const g = geoOf(l.n);
  const req = new Uint8Array(g.N);
  const cons: Cons[] = [];
  const varCons: number[][] = Array.from({ length: g.E }, () => []);
  for (let i = 0; i < g.N; i++) {
    const kind = l.cells[i]!;
    req[i] = isReq(kind) ? 1 : 0;
    const inc = [0, 1, 2, 3].map((d) => g.ed[i * 4 + d]!);
    const far = [0, 1, 2, 3].map((d) => g.bey[i * 4 + d]!);
    const vars: number[] = [];
    const add = (e: number): void => {
      if (e >= 0 && !vars.includes(e)) vars.push(e);
    };
    inc.forEach(add);
    if (kind === 'b' || kind === 'w') far.forEach(add);
    const pats: number[] = [];
    for (let m = 0; m < 1 << vars.length; m++) {
      const v = (e: number): number => (e < 0 ? 0 : (m >> vars.indexOf(e)) & 1);
      if (cellOk(kind, v(inc[0]!), v(inc[1]!), v(inc[2]!), v(inc[3]!), v(far[0]!), v(far[1]!), v(far[2]!), v(far[3]!))) pats.push(m);
    }
    const ci = cons.length;
    cons.push({ vars, pats });
    for (const e of vars) varCons[e]!.push(ci);
  }
  const p: Puz = { n: l.n, g, cells: l.cells, req, cons, varCons };
  puzCache.set(key, p);
  return p;
}

// ---------------------------------------------------------------- 輪の 判定（つながり）
interface Comp {
  cells: number[];
  ends: number[]; // 道の はし（次数 1 の マス）
}
function comps(P: Puz, st: Int8Array): { list: Comp[]; deg: Uint8Array } {
  const g = P.g;
  const par = new Int16Array(g.N);
  for (let i = 0; i < g.N; i++) par[i] = i;
  const find = (x: number): number => {
    while (par[x] !== x) {
      par[x] = par[par[x]!]!;
      x = par[x]!;
    }
    return x;
  };
  const deg = new Uint8Array(g.N);
  for (let e = 0; e < g.E; e++)
    if (st[e] === 1) {
      deg[g.a[e]!]!++;
      deg[g.b[e]!]!++;
      par[find(g.a[e]!)] = find(g.b[e]!);
    }
  const map = new Map<number, Comp>();
  for (let i = 0; i < g.N; i++) {
    if (!deg[i]) continue;
    const r = find(i);
    let c = map.get(r);
    if (!c) map.set(r, (c = { cells: [], ends: [] }));
    c.cells.push(i);
    if (deg[i] === 1) c.ends.push(i);
  }
  return { list: [...map.values()], deg };
}

/** 輪の 全体の 条件で 決まること。-1 = 矛盾、0 = なし、1 = 辺を決めた。 */
function loopStep(P: Puz, st: Int8Array, changed: number[]): number {
  const g = P.g;
  const { list, deg } = comps(P, st);
  if (!list.length) return 0;
  const closed = list.filter((c) => c.ends.length === 0);
  if (closed.length > 0) {
    if (list.length > 1) return -1;
    for (let i = 0; i < g.N; i++) if (P.req[i] && !deg[i]) return -1;
    let any = 0;
    for (let e = 0; e < g.E; e++)
      if (st[e] === 0) {
        st[e] = 2;
        changed.push(e);
        any = 1;
      }
    return any;
  }
  let any = 0;
  const allIn = list.length === 1 && Array.from({ length: g.N }, (_, i) => i).every((i) => !P.req[i] || deg[i]);
  for (const c of list) {
    if (c.ends.length !== 2) continue;
    const [x, y] = c.ends as [number, number];
    for (let d = 0; d < 4; d++) {
      if (g.nb[x * 4 + d] !== y) continue;
      const e = g.ed[x * 4 + d]!;
      if (st[e] === 0 && !allIn) {
        st[e] = 2;
        changed.push(e);
        any = 1;
      }
    }
  }
  return any;
}

// ---------------------------------------------------------------- 窓の 伝播
/** 窓（各マスの 局所ルール）を 固定点まで。false = 矛盾。st は 書きかわる。 */
export function propagate(P: Puz, st: Int8Array, seed?: number[]): boolean {
  const cons = P.cons;
  const inQ = new Uint8Array(cons.length);
  const queue: number[] = [];
  const push = (ci: number): void => {
    if (!inQ[ci]) {
      inQ[ci] = 1;
      queue.push(ci);
    }
  };
  if (seed) for (const e of seed) for (const ci of P.varCons[e]!) push(ci);
  else for (let ci = 0; ci < cons.length; ci++) push(ci);
  for (;;) {
    while (queue.length) {
      const ci = queue.pop()!;
      inQ[ci] = 0;
      const c = cons[ci]!;
      const k = c.vars.length;
      let tm = 0;
      let fm = 0;
      for (let j = 0; j < k; j++) {
        const s = st[c.vars[j]!]!;
        if (s === 1) tm |= 1 << j;
        else if (s === 2) fm |= 1 << j;
      }
      const full = (1 << k) - 1;
      let and = full;
      let or = 0;
      let cnt = 0;
      for (const p of c.pats) {
        if ((p & fm) !== 0 || (~p & tm & full) !== 0) continue;
        and &= p;
        or |= p;
        cnt++;
      }
      if (!cnt) return false;
      for (let j = 0; j < k; j++) {
        const e = c.vars[j]!;
        if (st[e] !== 0) continue;
        if ((and >> j) & 1) {
          st[e] = 1;
          for (const cj of P.varCons[e]!) push(cj);
        } else if (!((or >> j) & 1)) {
          st[e] = 2;
          for (const cj of P.varCons[e]!) push(cj);
        }
      }
    }
    const ch: number[] = [];
    const r = loopStep(P, st, ch);
    if (r < 0) return false;
    if (r === 0) return true;
    for (const e of ch) for (const ci of P.varCons[e]!) push(ci);
  }
}

/** 窓ごとに「合う 並びが 1 つは ある」だけ 見る（伝播は しない）。人の 矛盾の みつけ方。 */
export function consistent(P: Puz, st: Int8Array): boolean {
  for (const c of P.cons) {
    const k = c.vars.length;
    let tm = 0;
    let fm = 0;
    for (let j = 0; j < k; j++) {
      const s = st[c.vars[j]!]!;
      if (s === 1) tm |= 1 << j;
      else if (s === 2) fm |= 1 << j;
    }
    const full = (1 << k) - 1;
    let ok = false;
    for (const p of c.pats)
      if ((p & fm) === 0 && (~p & tm & full) === 0) {
        ok = true;
        break;
      }
    if (!ok) return false;
  }
  return loopStep(P, st.slice(), []) >= 0;
}

/** すべての 辺が 決まった 状態が 正解か（窓を すべて みたし、輪が 1 本）。 */
export function isSolvedState(P: Puz, st: Int8Array): boolean {
  const on = new Int8Array(P.g.E);
  for (let e = 0; e < P.g.E; e++) on[e] = st[e] === 1 ? 1 : 2;
  for (const c of P.cons) {
    let m = 0;
    for (let j = 0; j < c.vars.length; j++) if (on[c.vars[j]!] === 1) m |= 1 << j;
    if (!c.pats.includes(m)) return false;
  }
  const { list } = comps(P, on);
  return list.length === 1 && list[0]!.ends.length === 0;
}

// ---------------------------------------------------------------- 解の 数（深さ優先）
export function solveAll(P: Puz, limit = 2, start?: Int8Array): { count: number; sols: Int8Array[] } {
  const g = P.g;
  const sols: Int8Array[] = [];
  let count = 0;
  const rec = (st: Int8Array, seed?: number[]): void => {
    if (count >= limit) return;
    if (!propagate(P, st, seed)) return;
    // 分岐する 辺: 道の はしに つながる 未定の 辺を 先に
    let pick = -1;
    const deg = new Uint8Array(g.N);
    for (let e = 0; e < g.E; e++)
      if (st[e] === 1) {
        deg[g.a[e]!]!++;
        deg[g.b[e]!]!++;
      }
    for (let e = 0; e < g.E && pick < 0; e++) if (st[e] === 0 && (deg[g.a[e]!] === 1 || deg[g.b[e]!] === 1)) pick = e;
    if (pick < 0) for (let e = 0; e < g.E; e++) if (st[e] === 0) { pick = e; break; }
    if (pick < 0) {
      if (isSolvedState(P, st)) {
        count++;
        sols.push(st.slice());
      }
      return;
    }
    for (const v of [1, 2]) {
      const s2 = st.slice();
      s2[pick] = v;
      rec(s2, [pick]);
      if (count >= limit) return;
    }
  };
  const s0 = start ? start.slice() : new Int8Array(g.E);
  rec(s0);
  return { count, sols };
}

// ---------------------------------------------------------------- 手筋（人が 解く）
export const R = { DEG: 0, ROCK: 1, KURO: 2, KURO_WALL: 3, SHIRO: 4, SHIRO_WALL: 5, FISH: 6, MAGARI: 7, KURO_PAIR: 8, SHIRO_TRIO: 9, SHIRO_TURN: 10, LOOP: 11, TRY: 12 } as const;
export type RuleId = number;
export interface RuleMeta {
  id: RuleId;
  name: string;
  text: string;
  world: number; // 登場する ワールド（0 始まり）
  w: number; // 難しさの 重み
}
export const RULES: RuleMeta[] = [
  { id: R.DEG, name: 'みちは 2 ほん', text: '通る マスは 道が ちょうど 2 本。2 本そろったら 他は 通らない / 行きどまりは だめ', world: 0, w: 0.3 },
  { id: R.ROCK, name: 'いわは 通れない', text: 'いわの マスには 道が ない', world: 5, w: 0.2 },
  { id: R.KURO, name: 'くろだまは まがる', text: 'くろだまは そこで 曲がり、どちらへも 2 マス まっすぐ すすむ', world: 0, w: 1 },
  { id: R.KURO_WALL, name: 'かべぎわの くろだま', text: 'くろだまの 先が すぐ 盤の はしだと、その向きへは 2 マス すすめない → 反対へ', world: 1, w: 1.2 },
  { id: R.SHIRO, name: 'しろだまは まっすぐ', text: 'しろだまは まっすぐ 通る。ななめには 曲がらない', world: 0, w: 1 },
  { id: R.SHIRO_WALL, name: 'かべぎわの しろだま', text: '盤の はしの しろだまは、はしに そって まっすぐ 通る', world: 1, w: 1.2 },
  { id: R.FISH, name: 'さかなは 通る', text: 'さかなの マスは かならず 通る。行ける 道が 2 本なら 両方 通る', world: 6, w: 1 },
  { id: R.MAGARI, name: 'まがりマス', text: 'この マスでは かならず 曲がる（先の 長さは 自由）', world: 7, w: 1 },
  { id: R.KURO_PAIR, name: 'くろだま ふたつ', text: 'くろだまが となりあうと、その あいだは 通らない（2 マス まっすぐ に ならない）', world: 2, w: 2 },
  { id: R.SHIRO_TRIO, name: 'しろだま みっつ', text: 'しろだまが 3 つ 一列だと、まんなかは その列を 通れない → たてに 通る', world: 3, w: 2 },
  { id: R.SHIRO_TURN, name: 'しろだまの 先', text: 'しろだまは まっすぐ。両がわの 先が どちらも まっすぐは だめ。片がわが まっすぐなら 反対は 先で 曲がる', world: 3, w: 2.5 },
  { id: R.LOOP, name: 'ちいさな わは だめ', text: '道の りょうはしが くっつくと 輪が とじる。他に まだ 通る ところが あれば とじては いけない', world: 4, w: 3 },
  { id: R.TRY, name: 'ためしてみる', text: 'ここを 通る（通らない）と 仮定して 進めると、ルールに 合わなくなる → 反対が 正しい', world: 7, w: 8 },
];
export const RULE_BY_ID: Record<number, RuleMeta> = Object.fromEntries(RULES.map((r) => [r.id, r]));
export const ORDER: number[] = [R.DEG, R.ROCK, R.KURO_WALL, R.KURO, R.SHIRO_WALL, R.SHIRO, R.FISH, R.MAGARI, R.KURO_PAIR, R.SHIRO_TRIO, R.SHIRO_TURN, R.LOOP, R.TRY];
/** ワールド w（0 始まり）で 使える 手筋の ビットマスク。ためしてみるは W8 の 後半だけ。 */
export function allowOf(w: number, tryOk = false): number {
  let m = 0;
  for (const r of RULES) if (r.world <= w && (r.id !== R.TRY || tryOk)) m |= 1 << r.id;
  return m;
}
/** 面（ワールド wi・面 li、どちらも 0 始まり）で 使える 手筋。ためしてみるは W8 の 4・5 面目だけ。 */
export const levelAllow = (wi: number, li: number): number => allowOf(wi, wi === 7 && li >= 3);
export const ALL_RULES = RULES.reduce((m, r) => m | (1 << r.id), 0);

export interface Inf {
  e: number;
  v: 1 | 2;
  rule: number;
  cells: number[];
}
type Push = (e: number, v: 1 | 2, cells: number[]) => void;
const S = (st: Int8Array, e: number): number => (e < 0 ? 3 : st[e]!);

const RULE_FN: Record<number, (P: Puz, st: Int8Array, push: Push) => void> = {
  [R.DEG]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] === 'x') continue;
      let on = 0;
      const unk: number[] = [];
      for (let d = 0; d < 4; d++) {
        const e = g.ed[i * 4 + d]!;
        if (e < 0) continue;
        if (st[e] === 1) on++;
        else if (st[e] === 0) unk.push(e);
      }
      if (on === 2) for (const e of unk) push(e, 2, [i]);
      else if (on === 1 && unk.length === 1) push(unk[0]!, 1, [i]);
      else if (on === 0 && !P.req[i] && unk.length === 1) push(unk[0]!, 2, [i]);
    }
    const { list } = comps(P, st);
    if (list.length === 1 && list[0]!.ends.length === 0) for (let e = 0; e < g.E; e++) if (st[e] === 0) push(e, 2, list[0]!.cells);
  },
  [R.ROCK]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++)
      if (P.cells[i] === 'x')
        for (let d = 0; d < 4; d++) {
          const e = g.ed[i * 4 + d]!;
          if (e >= 0 && st[e] === 0) push(e, 2, [i]);
        }
  },
  [R.KURO]: (P, st, push) => axisRule(P, st, push, 'b', true),
  [R.MAGARI]: (P, st, push) => axisRule(P, st, push, 'm', false),
  [R.KURO_WALL]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'b') continue;
      for (let d = 0; d < 4; d++) {
        const e = g.ed[i * 4 + d]!;
        if (e >= 0 && st[e] === 0 && g.bey[i * 4 + d] === -1) push(e, 2, [i]);
      }
    }
  },
  [R.SHIRO]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'w') continue;
      const [L, R2, U, D] = [0, 1, 2, 3].map((d) => g.ed[i * 4 + d]!) as [number, number, number, number];
      const imH = S(st, L) === 2 || S(st, R2) === 2 || S(st, U) === 1 || S(st, D) === 1;
      const imV = S(st, U) === 2 || S(st, D) === 2 || S(st, L) === 1 || S(st, R2) === 1;
      if (imH && !imV) setAxis(push, i, [U, D], [L, R2], st);
      else if (imV && !imH) setAxis(push, i, [L, R2], [U, D], st);
    }
  },
  [R.SHIRO_WALL]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'w') continue;
      const [L, R2, U, D] = [0, 1, 2, 3].map((d) => g.ed[i * 4 + d]!) as [number, number, number, number];
      if (L < 0 || R2 < 0) setAxis(push, i, [U, D], [L, R2], st);
      else if (U < 0 || D < 0) setAxis(push, i, [L, R2], [U, D], st);
    }
  },
  [R.FISH]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'f') continue;
      const av: number[] = [];
      for (let d = 0; d < 4; d++) {
        const e = g.ed[i * 4 + d]!;
        if (e >= 0 && st[e] !== 2) av.push(e);
      }
      if (av.length === 2) for (const e of av) if (st[e] === 0) push(e, 1, [i]);
    }
  },
  [R.KURO_PAIR]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'b') continue;
      for (const d of [1, 3]) {
        const j = g.nb[i * 4 + d]!;
        if (j >= 0 && P.cells[j] === 'b') {
          const e = g.ed[i * 4 + d]!;
          if (st[e] === 0) push(e, 2, [i, j]);
        }
      }
    }
  },
  [R.SHIRO_TRIO]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'w') continue;
      for (const [d1, d2, p1, p2] of [[0, 1, 2, 3], [2, 3, 0, 1]] as const) {
        const x = g.nb[i * 4 + d1]!;
        const y = g.nb[i * 4 + d2]!;
        if (x < 0 || y < 0 || P.cells[x] !== 'w' || P.cells[y] !== 'w') continue;
        for (const d of [d1, d2]) if (st[g.ed[i * 4 + d]!] === 0) push(g.ed[i * 4 + d]!, 2, [x, i, y]);
        for (const d of [p1, p2]) {
          const e = g.ed[i * 4 + d]!;
          if (e >= 0 && st[e] === 0) push(e, 1, [x, i, y]);
        }
      }
    }
  },
  [R.SHIRO_TURN]: (P, st, push) => {
    const g = P.g;
    for (let i = 0; i < g.N; i++) {
      if (P.cells[i] !== 'w') continue;
      for (const [d1, d2] of [[0, 1], [2, 3]] as const) {
        if (S(st, g.ed[i * 4 + d1]!) !== 1 || S(st, g.ed[i * 4 + d2]!) !== 1) continue;
        const b1 = g.bey[i * 4 + d1]!;
        const b2 = g.bey[i * 4 + d2]!;
        if (b1 >= 0 && b2 >= 0) {
          if (st[b2] === 1 && st[b1] === 0) push(b1, 2, [i, g.nb[i * 4 + d1]!, g.nb[i * 4 + d2]!]);
          if (st[b1] === 1 && st[b2] === 0) push(b2, 2, [i, g.nb[i * 4 + d1]!, g.nb[i * 4 + d2]!]);
        }
      }
    }
  },
  [R.LOOP]: (P, st, push) => {
    const g = P.g;
    const { list, deg } = comps(P, st);
    if (list.some((c) => c.ends.length === 0)) return;
    const allIn = list.length === 1 && Array.from({ length: g.N }, (_, i) => i).every((i) => !P.req[i] || deg[i]);
    if (allIn) return;
    for (const c of list) {
      if (c.ends.length !== 2) continue;
      const [x, y] = c.ends as [number, number];
      for (let d = 0; d < 4; d++) {
        if (g.nb[x * 4 + d] !== y) continue;
        const e = g.ed[x * 4 + d]!;
        if (st[e] === 0) push(e, 2, [x, y]);
      }
    }
  },
};

function setAxis(push: Push, i: number, on: number[], off: number[], st: Int8Array): void {
  for (const e of on) if (e >= 0 && st[e] === 0) push(e, 1, [i]);
  for (const e of off) if (e >= 0 && st[e] === 0) push(e, 2, [i]);
}
/** くろだま / まがりマス: 横に 1 本・縦に 1 本。くろだまは 道の 先も まっすぐ。 */
function axisRule(P: Puz, st: Int8Array, push: Push, kind: string, arms: boolean): void {
  const g = P.g;
  for (let i = 0; i < g.N; i++) {
    if (P.cells[i] !== kind) continue;
    for (const [d1, d2] of [[0, 1], [2, 3]] as const) {
      const e1 = g.ed[i * 4 + d1]!;
      const e2 = g.ed[i * 4 + d2]!;
      const s1 = S(st, e1);
      const s2 = S(st, e2);
      if (s1 === 1 && s2 === 0) push(e2, 2, [i]);
      else if (s2 === 1 && s1 === 0) push(e1, 2, [i]);
      else if ((s1 === 2 || s1 === 3) && s2 === 0) push(e2, 1, [i]);
      else if ((s2 === 2 || s2 === 3) && s1 === 0) push(e1, 1, [i]);
    }
    if (!arms) continue;
    for (let d = 0; d < 4; d++) {
      const e = g.ed[i * 4 + d]!;
      const be = g.bey[i * 4 + d]!;
      if (e < 0 || be < 0) continue;
      if (st[e] === 1 && st[be] === 0) push(be, 1, [i, g.nb[i * 4 + d]!]);
      else if (st[e] === 0 && st[be] === 2) push(e, 2, [i, g.nb[i * 4 + d]!]);
    }
  }
}

export interface Step {
  rule: number;
  infs: Inf[];
}
export interface Human {
  st: Int8Array;
  solved: boolean;
  steps: Step[];
  used: Record<number, number>;
}

function applyInfs(st: Int8Array, infs: Inf[]): void {
  for (const f of infs) if (st[f.e] === 0) st[f.e] = f.v;
}
function collect(P: Puz, st: Int8Array, rule: number): Inf[] {
  const out: Inf[] = [];
  const seen = new Set<number>();
  RULE_FN[rule]!(P, st, (e, v, cells) => {
    if (e < 0 || st[e] !== 0 || seen.has(e)) return;
    seen.add(e);
    out.push({ e, v, rule, cells });
  });
  return out;
}
/** 人の 手筋だけで 進める。1 つの 手筋が 効いたら、また 最初の やさしい 手筋から。 */
export function humanSolve(P: Puz, allow: number, start?: Int8Array, maxSteps = 4000): Human {
  const st = start ? start.slice() : new Int8Array(P.g.E);
  const steps: Step[] = [];
  const used: Record<number, number> = {};
  for (let guard = 0; guard < maxSteps; guard++) {
    let fired = false;
    for (const id of ORDER) {
      if (!((allow >> id) & 1) || id === R.TRY) continue;
      const infs = collect(P, st, id);
      if (!infs.length) continue;
      applyInfs(st, infs);
      steps.push({ rule: id, infs });
      used[id] = (used[id] ?? 0) + 1;
      fired = true;
      break;
    }
    if (!fired && (allow >> R.TRY) & 1) {
      const t = tryStep(P, st, allow & ~(1 << R.TRY));
      if (t) {
        applyInfs(st, [t]);
        steps.push({ rule: R.TRY, infs: [t] });
        used[R.TRY] = (used[R.TRY] ?? 0) + 1;
        fired = true;
      }
    }
    if (!fired) break;
  }
  let full = true;
  for (let e = 0; e < P.g.E; e++) if (st[e] === 0) full = false;
  return { st, solved: full && isSolvedState(P, st), steps, used };
}

/** ためしてみる: 1 つ 仮定して 手筋で 進め、ルールに 合わなくなったら 反対が 正しい。 */
function tryStep(P: Puz, st: Int8Array, allow: number): Inf | null {
  const g = P.g;
  const deg = new Uint8Array(g.N);
  for (let e = 0; e < g.E; e++)
    if (st[e] === 1) {
      deg[g.a[e]!]!++;
      deg[g.b[e]!]!++;
    }
  const cand: number[] = [];
  for (let e = 0; e < g.E; e++) if (st[e] === 0) cand.push(e);
  // 道の はしに つながる 辺・しるしの ある マスの 辺を 先に
  const score = (e: number): number => (deg[g.a[e]!] === 1 || deg[g.b[e]!] === 1 ? 0 : P.req[g.a[e]!] || P.req[g.b[e]!] ? 1 : 2);
  cand.sort((x, y) => score(x) - score(y) || x - y);
  for (const e of cand) {
    for (const v of [1, 2] as const) {
      const s2 = st.slice();
      s2[e] = v;
      const h = humanSolve(P, allow, s2, 400);
      if (!consistent(P, h.st)) return { e, v: (3 - v) as 1 | 2, rule: R.TRY, cells: [g.a[e]!, g.b[e]!] };
    }
  }
  return null;
}

// ---------------------------------------------------------------- まちがい（赤）
export interface Errs {
  edges: Set<number>;
  cells: Set<number>;
}
/** 道（1）だけから 確実に まちがいと 言える ものを 返す。正解に 向かう 途中では 出ない。 */
export function errorsOf(P: Puz, st: Int8Array): Errs {
  const g = P.g;
  const edges = new Set<number>();
  const cells = new Set<number>();
  const on = (e: number): number => (e >= 0 && st[e] === 1 ? 1 : 0);
  const mark = (i: number): void => {
    cells.add(i);
    for (let d = 0; d < 4; d++) {
      const e = g.ed[i * 4 + d]!;
      if (on(e)) edges.add(e);
    }
  };
  const deg = new Uint8Array(g.N);
  for (let e = 0; e < g.E; e++)
    if (st[e] === 1) {
      deg[g.a[e]!]!++;
      deg[g.b[e]!]!++;
    }
  for (let i = 0; i < g.N; i++) {
    const k = P.cells[i]!;
    const [L, R2, U, D] = [0, 1, 2, 3].map((d) => on(g.ed[i * 4 + d]!)) as [number, number, number, number];
    if (deg[i]! > 2) {
      mark(i);
      continue;
    }
    if (k === 'x' && deg[i]) mark(i);
    if (k === 'b' || k === 'm') {
      if ((L && R2) || (U && D)) mark(i);
    }
    if (k === 'w' && ((L || R2) && (U || D))) mark(i);
    // となりが かくていした 形から わかる まちがい
    if (k === 'b') {
      for (let d = 0; d < 4; d++) {
        const x = g.nb[i * 4 + d]!;
        if (x < 0 || !on(g.ed[i * 4 + d]!)) continue;
        if (deg[x] === 2 && !on(g.bey[i * 4 + d]!)) mark(i); // 先で 曲がってしまった
      }
    }
    if (k === 'w' && L + R2 + U + D === 2) {
      const ax: [number, number] | null = L && R2 ? [0, 1] : U && D ? [2, 3] : null;
      if (ax) {
        const st2 = ax.map((d) => {
          const x = g.nb[i * 4 + d]!;
          return x >= 0 && deg[x] === 2 && on(g.bey[i * 4 + d]!) ? 1 : 0;
        });
        if (st2[0] && st2[1]) mark(i); // りょうがわの 先が まっすぐ
      }
    }
  }
  // 閉じた 輪が あるのに、他の 道・しるしが ある
  const { list } = comps(P, st);
  const closed = list.filter((c) => c.ends.length === 0);
  if (closed.length) {
    const lone = list.length === 1;
    for (const c of closed) {
      const miss = Array.from({ length: g.N }, (_, i) => i).some((i) => P.req[i] && !deg[i]);
      if (!lone || miss) for (const i of c.cells) mark(i);
    }
  }
  return { edges, cells };
}

export const isSolved = (P: Puz, st: Int8Array): boolean => isSolvedState(P, st) && errorsOf(P, st).cells.size === 0;

// ---------------------------------------------------------------- ヒント
export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; edges: number[]; text: string }
  | { kind: 'move'; rule: number; name: string; text: string; edges: { e: number; v: 1 | 2 }[]; cells: number[] };

/** st = 今の 盤（0/1/2）。sol = 正解の 辺（'0'/'1'）。 */
export function hintFor(P: Puz, st: Int8Array, sol: string, allow: number): Hint {
  const g = P.g;
  const bad: number[] = [];
  for (let e = 0; e < g.E; e++) if ((st[e] === 1 && sol[e] !== '1') || (st[e] === 2 && sol[e] === '1')) bad.push(e);
  if (bad.length) {
    const ons = bad.filter((e) => st[e] === 1);
    const use = ons.length ? ons : bad;
    return { kind: 'mistake', edges: use, text: ons.length ? `この ${ons.length} 本の 道は ちがうみたい（オレンジの ところ）。けすか、もどして みて` : 'この ×は ちがうみたい。ここは 通るよ（もういちど タップで なしに もどる）' };
  }
  const want: number[] = [];
  for (let e = 0; e < g.E; e++) if (sol[e] === '1' && st[e] !== 1) want.push(e);
  if (!want.length) return { kind: 'done' };
  // 手筋で 進める。「道」が 決まる 最初の 手筋を 見せる（その 前の「通らない」は ×の まま 進める）
  const cur = st.slice();
  for (let e = 0; e < g.E; e++) if (cur[e] === 2 && sol[e] === '1') cur[e] = 0;
  for (let guard = 0; guard < 800; guard++) {
    let step: Step | null = null;
    for (const id of ORDER) {
      if (!((allow >> id) & 1) || id === R.TRY) continue;
      const infs = collect(P, cur, id);
      if (infs.length) {
        step = { rule: id, infs };
        break;
      }
    }
    if (!step && (allow >> R.TRY) & 1) {
      const t = tryStep(P, cur, allow & ~(1 << R.TRY));
      if (t) step = { rule: R.TRY, infs: [t] };
    }
    if (!step) break;
    const gain = step.infs.filter((f) => f.v === 1 && st[f.e] !== 1);
    if (gain.length) {
      const m = RULE_BY_ID[step.rule]!;
      const cells = [...new Set(step.infs.flatMap((f) => f.cells))];
      return { kind: 'move', rule: step.rule, name: m.name, text: m.text, edges: step.infs.filter((f) => st[f.e] === 0).map((f) => ({ e: f.e, v: f.v })), cells };
    }
    applyInfs(cur, step.infs);
  }
  // 手筋で 進めない とき（ふつうは 起きない）: 正解の 辺を 1 本 教える
  const e = want[0]!;
  return { kind: 'move', rule: -1, name: 'ここは 通る', text: 'この 辺は 輪の 一部', edges: [{ e, v: 1 }], cells: [g.a[e]!, g.b[e]!] };
}

// ---------------------------------------------------------------- でたらめ成功率
/** 各マスの 局所ルール（そのマスの 4 辺だけ）を みたす 辺の 引きかたの 数 → 1 / その数 の log10（実装 A: マスごとの 帯 DP）。 */
export function randomRate(n: number, cells: string): number {
  let cur = new Map<number, number>([[0, 1]]);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const kind = cells[r * n + c]!;
      const nx = new Map<number, number>();
      for (const [key, cnt] of cur) {
        const left = key & 1;
        const up = r > 0 ? (key >> (1 + c)) & 1 : 0;
        for (let right = 0; right <= (c < n - 1 ? 1 : 0); right++)
          for (let down = 0; down <= (r < n - 1 ? 1 : 0); down++) {
            if (!cellOkLocal(kind, left, right, up, down)) continue;
            const mask = (key & ~(1 << (1 + c))) | (down << (1 + c));
            const k2 = (mask & ~1) | right;
            nx.set(k2, (nx.get(k2) ?? 0) + cnt);
          }
      }
      cur = nx;
    }
  }
  let total = 0;
  for (const v of cur.values()) total += v;
  return -Math.log10(total);
}

// ---------------------------------------------------------------- ワールドの 文
export interface WorldText {
  name: string;
  teach: string;
  kinds: string; // 出てくる しるし
}
export const WORLD_TEXT: WorldText[] = [
  { name: 'たまの みち', teach: 'ぐるっと 1 周の 輪を ひこう。くろだまは そこで 曲がり、しろだまは まっすぐ 通る', kinds: 'bw' },
  { name: 'かべぎわ', teach: '盤の はしの たまは、行ける 向きが かぎられるよ', kinds: 'bw' },
  { name: 'くろの ならび', teach: 'くろだまが となりあったら どうなる？', kinds: 'bw' },
  { name: 'しろの ならび', teach: 'しろだまが ならんだら 先の ようすを 見よう', kinds: 'bw' },
  { name: 'ひとつの わ', teach: '輪が 小さく 閉じてしまうと だめ。道は ぜんぶ 1 本に つながる', kinds: 'bw' },
  { name: 'いわの みち', teach: 'いわは 通れない。まわりの 道を 考えよう', kinds: 'bwx' },
  { name: 'さかなの みち', teach: 'さかなの マスは かならず 通る', kinds: 'bwxf' },
  { name: 'まがりかど', teach: 'まがりマスは かならず 曲がる。むずかしい ときは「ためしてみる」', kinds: 'bwxfm' },
];
export const WORLD_NAMES = WORLD_TEXT.map((w) => w.name);

/** 面の 説明（1 面目は ワールドの 説明、2〜5 面目は その 面で 使う いちばん あたらしい 手筋）。 */
export function tipFor(wi: number, li: number, use: number[]): string {
  if (li === 0) return WORLD_TEXT[wi]!.teach;
  const cand = use.filter((r) => r !== R.DEG && r !== R.ROCK);
  if (!cand.length) return '';
  cand.sort((a, b) => RULE_BY_ID[b]!.world - RULE_BY_ID[a]!.world || b - a);
  const m = RULE_BY_ID[cand[0]!]!;
  return `手筋「${m.name}」`;
}
