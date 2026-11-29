// 検算（npm test）。実装 A（src/logic.ts: 窓の 伝播 + 深さ優先 / 手筋）と、まったく 別の 実装 B（このファイル:
// マスを ならべ順に 1 つずつ 決める 全探索）で 全 40 面を 確かめる。
//   ・解の数が 1、解が 一致、でたらめ成功率が 一致
//   ・ワールドの 設計（しるし・手筋の 必須性・ためしてみる）・単調性
//   ・ヒントで 空から 完走、途中・まちがい 混入からも 完走、偽の 赤が 出ない、違反は 赤に できる
import { readFileSync } from 'node:fs';
import { ALL_RULES, RULE_BY_ID, R, WORLD_TEXT, errorsOf, geoOf, hintFor, humanSolve, isSolved, levelAllow, puzOf, randomRate, solveAll, type LevelDef } from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { PLAN } from './plan.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
let fails = 0;
const ng = (m: string): void => {
  fails++;
  console.log(`  × ${m}`);
};
const t00 = Date.now();

// ---------------------------------------------------------------- 実装 B
function solveB(n: number, cells: string, limit: number): { count: number; first: string | null } {
  const N = n * n;
  const Rr = new Uint8Array(N); // 右へ 出る 辺
  const Dd = new Uint8Array(N); // 下へ 出る 辺
  let count = 0;
  let first: string | null = null;
  const edgeDir = (x: number, d: number): number => {
    const c = x % n;
    if (d === 0) return c > 0 ? Rr[x - 1]! : 0;
    if (d === 1) return Rr[x]!;
    if (d === 2) return x >= n ? Dd[x - n]! : 0;
    return Dd[x]!;
  };
  const OFF = [-1, 1, -n, n];
  const shapeOk = (j: number): boolean => {
    const k = cells[j]!;
    const e = [0, 1, 2, 3].map((d) => edgeDir(j, d));
    if (k === 'b') {
      for (let d = 0; d < 4; d++) {
        if (!e[d]) continue;
        const x = j + OFF[d]!;
        if (!edgeDir(x, d)) return false;
      }
    } else if (k === 'w') {
      const ax = e[0] && e[1] ? [0, 1] : [2, 3];
      const t1 = !edgeDir(j + OFF[ax[0]!]!, ax[0]!);
      const t2 = !edgeDir(j + OFF[ax[1]!]!, ax[1]!);
      if (!t1 && !t2) return false;
    }
    return true;
  };
  /** 閉じた 輪が できたか。できたら 他に 辺が あれば ng（false）、なければ locked にする。 */
  const closedCheck = (upto: number): { ok: boolean; locked: boolean } => {
    // upto 行目 までの マスを 見る。下へ 出る 辺（upto 行目）は まだ 先が ないので 数えない
    const rows = upto + 1;
    const cnt = rows * n;
    const par = Array.from({ length: cnt }, (_, i) => i);
    const find = (x: number): number => {
      while (par[x] !== x) x = par[x] = par[par[x]!]!;
      return x;
    };
    const deg = new Uint8Array(cnt);
    let total = 0;
    for (let i = 0; i < cnt; i++) {
      if (Rr[i]) {
        par[find(i)] = find(i + 1);
        deg[i]!++;
        deg[i + 1]!++;
        total++;
      }
      if (Dd[i] && i + n < cnt) {
        par[find(i)] = find(i + n);
        deg[i]!++;
        deg[i + n]!++;
        total++;
      }
      if (Dd[i] && i + n >= cnt) total++; // 下へ 出ている（まだ 閉じていない 印）
    }
    const bad = new Set<number>();
    for (let i = 0; i < cnt; i++) if (Dd[i] && i + n >= cnt) bad.add(find(i));
    const comp = new Map<number, number[]>();
    for (let i = 0; i < cnt; i++) if (deg[i]) (comp.get(find(i)) ?? comp.set(find(i), []).get(find(i))!).push(i);
    for (const [root, cs] of comp) {
      if (bad.has(root)) continue;
      if (cs.every((i) => deg[i] === 2)) {
        // 閉じた 輪。辺の 数 = 輪の マス数。他に 辺が あれば だめ
        if (total !== cs.length) return { ok: false, locked: false };
        return { ok: true, locked: true };
      }
    }
    return { ok: true, locked: false };
  };
  const rec = (i: number, locked: boolean): void => {
    if (count >= limit) return;
    if (i === N) {
      for (let j = N - n; j < N; j++) if (!shapeOk(j)) return;
      // つながり: 辺の ある マスが 1 つの 輪
      let start = -1;
      let deg2 = 0;
      for (let x = 0; x < N; x++) {
        const dg = edgeDir(x, 0) + edgeDir(x, 1) + edgeDir(x, 2) + edgeDir(x, 3);
        if (dg) {
          deg2++;
          if (start < 0) start = x;
        }
      }
      if (start < 0) return;
      const seen = new Uint8Array(N);
      const stack = [start];
      seen[start] = 1;
      let reach = 0;
      while (stack.length) {
        const x = stack.pop()!;
        reach++;
        for (let d = 0; d < 4; d++) if (edgeDir(x, d)) {
          const y = x + OFF[d]!;
          if (!seen[y]) {
            seen[y] = 1;
            stack.push(y);
          }
        }
      }
      if (reach !== deg2) return;
      count++;
      if (!first) {
        let s = '';
        for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) s += Rr[r * n + c] ? '1' : '0';
        for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) s += Dd[r * n + c] ? '1' : '0';
        first = s;
      }
      return;
    }
    const r = Math.floor(i / n);
    const c = i % n;
    const L = c > 0 ? Rr[i - 1]! : 0;
    const U = r > 0 ? Dd[i - n]! : 0;
    const k = cells[i]!;
    for (let right = 0; right <= (c < n - 1 && !locked ? 1 : 0); right++) {
      for (let down = 0; down <= (r < n - 1 && !locked ? 1 : 0); down++) {
        const deg = L + U + right + down;
        if (deg !== 0 && deg !== 2) continue;
        if (k === 'x' && deg) continue;
        if (k === 'f' && deg !== 2) continue;
        if ((k === 'b' || k === 'm') && !(L + right === 1 && U + down === 1)) continue;
        if (k === 'w' && !((L && right) || (U && down))) continue;
        Rr[i] = right;
        Dd[i] = down;
        let ok = true;
        if (r > 0 && !shapeOk(i - n)) ok = false;
        let lk = locked;
        if (ok && c === n - 1) {
          const cl = closedCheck(r);
          if (!cl.ok) ok = false;
          else if (cl.locked) lk = true;
        }
        if (ok) rec(i + 1, lk);
        Rr[i] = 0;
        Dd[i] = 0;
        if (count >= limit) return;
      }
    }
  };
  rec(0, false);
  return { count, first };
}

/** B の でたらめ成功率: 行ごとに（上からの 辺・横の 辺・下への 辺）を 全部ならべて 数える。 */
function rateB(n: number, cells: string): number {
  const ok = (k: string, L: number, Rg: number, U: number, D: number): boolean => {
    const deg = L + Rg + U + D;
    if (k === 'x') return deg === 0;
    if (k === 'f') return deg === 2;
    if (k === 'm' || k === 'b') return L + Rg === 1 && U + D === 1;
    if (k === 'w') return deg === 2 && ((L && Rg) || (U && D)) ? true : false;
    return deg === 0 || deg === 2;
  };
  let cur = new Map<number, number>([[0, 1]]);
  for (let r = 0; r < n; r++) {
    const nx = new Map<number, number>();
    for (const [u, cnt] of cur) {
      const hMax = 1 << (n - 1);
      const dMax = r < n - 1 ? 1 << n : 1;
      for (let h = 0; h < hMax; h++) {
        for (let d = 0; d < dMax; d++) {
          let good = true;
          for (let c = 0; c < n && good; c++) {
            const L = c > 0 ? (h >> (c - 1)) & 1 : 0;
            const Rg = c < n - 1 ? (h >> c) & 1 : 0;
            if (!ok(cells[r * n + c]!, L, Rg, (u >> c) & 1, (d >> c) & 1)) good = false;
          }
          if (good) nx.set(d, (nx.get(d) ?? 0) + cnt);
        }
      }
    }
    cur = nx;
  }
  let t = 0;
  for (const v of cur.values()) t += v;
  return -Math.log10(t);
}

// ---------------------------------------------------------------- 構造
const all = worlds.flatMap((w, wi) => w.levels.map((l, li) => ({ wi, li, def: l })));
if (worlds.length !== 8 || worlds.some((w) => w.levels.length !== 5)) ng('8 ワールド × 5 面ではない');
console.log(`面: ${all.length}`);

const rows: { id: string; n: number; clues: number; rate: number; hard: number; tier: number; ms: number }[] = [];
let prevN = 0;
for (const { wi, li, def } of all) {
  const t0 = Date.now();
  const n = def.n;
  const g = geoOf(n);
  const plan = PLAN[wi]!;
  if (def.id !== `${wi + 1}-${li + 1}`) ng(`${def.id}: id`);
  if (def.cells.length !== n * n || def.sol.length !== g.E) ng(`${def.id}: 長さ`);
  if (n !== plan.sizes[li]) ng(`${def.id}: 盤の 大きさが 設計と ちがう`);
  if (li === 0) prevN = 0;
  if (n < prevN) ng(`${def.id}: 盤の 大きさが ワールドの 中で 小さくなる`);
  prevN = n;
  for (const k of def.cells) if (k !== '.' && !WORLD_TEXT[wi]!.kinds.includes(k)) ng(`${def.id}: このワールドに ないしるし ${k}`);
  if (plan.newKind && !def.cells.includes(plan.newKind)) ng(`${def.id}: あたらしい しるし ${plan.newKind} が ない`);
  const P = puzOf(def);
  // 解の数・解（A と B）
  const A = solveAll(P, 2);
  const B = solveB(n, def.cells, 2);
  if (A.count !== 1) ng(`${def.id}: A の 解の数 ${A.count}`);
  if (B.count !== 1) ng(`${def.id}: B の 解の数 ${B.count}`);
  const solA = A.sols[0] ? Array.from(A.sols[0], (v) => (v === 1 ? '1' : '0')).join('') : '';
  if (solA !== def.sol) ng(`${def.id}: A の 解が levels.json と ちがう`);
  if (B.first !== def.sol) ng(`${def.id}: B の 解が levels.json と ちがう`);
  // でたらめ成功率
  const rA = randomRate(n, def.cells);
  const rB = rateB(n, def.cells);
  if (Math.abs(rA - rB) > 1e-6) ng(`${def.id}: でたらめ成功率が A=${rA.toFixed(4)} B=${rB.toFixed(4)}`);
  if (Math.abs(rA - def.rate) > 2e-3) ng(`${def.id}: levels.json の rate が ちがう`);
  // 手筋
  const allow = levelAllow(wi, li);
  const h = humanSolve(P, allow);
  if (!h.solved) ng(`${def.id}: 手筋だけで 解けない`);
  const need = plan.need[li];
  if (need !== undefined) {
    if (!((allow >> need) & 1)) ng(`${def.id}: need が 使えない`);
    if (humanSolve(P, allow & ~(1 << need)).solved) ng(`${def.id}: 手筋「${RULE_BY_ID[need]!.name}」が なくても 解ける`);
  }
  if (li < 3 || wi < 7) if (h.used[R.TRY]) ng(`${def.id}: ためしてみるを 使っている`);
  if (wi === 7 && li < 3 && humanSolve(P, allow & ~(1 << R.TRY)).solved === false) ng(`${def.id}: ためしてみる なしで 解けない`);
  // 手筋の 段（使った 手筋の いちばん あたらしい ワールド）
  const tier = Math.max(...Object.keys(h.used).map((r) => RULE_BY_ID[Number(r)]!.world)) + 1;
  rows.push({ id: def.id, n, clues: [...def.cells].filter((c) => c !== '.').length, rate: rA, hard: def.hard, tier, ms: Date.now() - t0 });
}
// W3 の 1 面目に くろの ならび
{
  const d = worlds[2]!.levels[0]!;
  const n = d.n;
  let pair = false;
  for (let i = 0; i < n * n; i++) if (d.cells[i] === 'b' && ((i % n < n - 1 && d.cells[i + 1] === 'b') || (i + n < n * n && d.cells[i + n] === 'b'))) pair = true;
  if (!pair) ng('3-1: くろの ならびが ない');
}

// ---------------------------------------------------------------- ワールドごとの 表
console.log('\nワールド | 盤 | しるし数(平均) | でたらめ成功率 log10 平均 | 手筋の 段');
const avg: number[] = [];
for (let w = 0; w < 8; w++) {
  const rs = rows.filter((r) => r.id.startsWith(`${w + 1}-`));
  const a = rs.reduce((s, r) => s + r.rate, 0) / rs.length;
  avg.push(a);
  console.log(`W${w + 1} ${WORLD_TEXT[w]!.name} | ${[...new Set(rs.map((r) => r.n))].join('/')} | ${(rs.reduce((s, r) => s + r.clues, 0) / rs.length).toFixed(1)} | ${a.toFixed(2)} | ${rs.map((r) => r.tier).join(',')}`);
  if (w > 0 && !(a < avg[w - 1]!)) ng(`W${w + 1}: でたらめ成功率の 平均が 前の ワールドより 下がらない`);
}
console.log(`各面 rate: ${rows.map((r) => r.rate.toFixed(1)).join(' ')}`);

// ---------------------------------------------------------------- ヒントで 完走
const applyHint = (P: ReturnType<typeof puzOf>, st: Int8Array, hnt: ReturnType<typeof hintFor>): boolean => {
  if (hnt.kind === 'done') return false;
  if (hnt.kind === 'mistake') {
    for (const e of hnt.edges) st[e] = 0;
    return true;
  }
  for (const m of hnt.edges) st[m.e] = m.v;
  void P;
  return true;
};
let maxHints = 0;
let stuckHints = 0;
for (const { wi, li, def } of all) {
  const P = puzOf(def);
  const allow = levelAllow(wi, li);
  const st = new Int8Array(P.g.E);
  let k = 0;
  while (k < 400) {
    const hnt = hintFor(P, st, def.sol, allow);
    if (hnt.kind === 'done') break;
    if (hnt.kind === 'move' && hnt.rule < 0) stuckHints++;
    applyHint(P, st, hnt);
    k++;
  }
  if (!isSolved(P, st)) ng(`${def.id}: ヒントで 完走できない（${k} 回）`);
  maxHints = Math.max(maxHints, k);
}
console.log(`\nヒントで 空から 完走: 最大 ${maxHints} 回、手筋で 進めず 正解から 教えた 回数 ${stuckHints}`);
if (stuckHints) ng('手筋で 進めない 面が ある');

// 途中・まちがい 混入
{
  const rnd = mulberry32(2026);
  let runs = 0;
  let bad = 0;
  for (let t = 0; t < 200; t++) {
    const { wi, li, def } = all[Math.floor(rnd() * all.length)]!;
    const P = puzOf(def);
    const allow = levelAllow(wi, li);
    const st = new Int8Array(P.g.E);
    const mix = t % 2 === 1;
    for (let e = 0; e < P.g.E; e++) if (def.sol[e] === '1' && rnd() < 0.5) st[e] = 1;
    if (mix) {
      for (let q = 0; q < 2; q++) {
        const e = Math.floor(rnd() * P.g.E);
        if (st[e] === 0) st[e] = def.sol[e] === '1' ? 2 : 1;
      }
    }
    let k = 0;
    while (k < 500) {
      const hnt = hintFor(P, st, def.sol, allow);
      if (hnt.kind === 'done') break;
      applyHint(P, st, hnt);
      k++;
    }
    runs++;
    if (!isSolved(P, st)) bad++;
  }
  console.log(`途中 / まちがい 混入からの 完走: ${runs - bad}/${runs}`);
  if (bad) ng('混入からの 完走に 失敗');
}

// 偽の 赤（正解の 部分集合では 赤が 出ない）
{
  const rnd = mulberry32(77);
  let fp = 0;
  const T = 1500;
  for (let t = 0; t < T; t++) {
    const { def } = all[Math.floor(rnd() * all.length)]!;
    const P = puzOf(def);
    const st = new Int8Array(P.g.E);
    const p = rnd();
    for (let e = 0; e < P.g.E; e++) if (def.sol[e] === '1' && rnd() < p) st[e] = 1;
    const er = errorsOf(P, st);
    if (er.cells.size || er.edges.size) fp++;
  }
  console.log(`偽の 赤: ${fp}/${T}`);
  if (fp) ng('偽の 赤が 出る');
}

// 違反は 赤に できる
{
  const def = worlds[4]!.levels[2]!;
  const P = puzOf(def);
  const g = P.g;
  const sol = Int8Array.from(def.sol, (c) => (c === '1' ? 1 : 0));
  let seen = { deg3: 0, blackStraight: 0, whiteBend: 0, smallLoop: 0 };
  const rnd = mulberry32(5);
  // 次数 3
  for (let t = 0; t < 40; t++) {
    const st = sol.slice();
    const i = Math.floor(rnd() * g.N);
    for (let d = 0; d < 4; d++) {
      const e = g.ed[i * 4 + d]!;
      if (e >= 0) st[e] = 1;
    }
    let deg = 0;
    for (let d = 0; d < 4; d++) if (g.ed[i * 4 + d]! >= 0) deg++;
    if (deg >= 3 && errorsOf(P, st).cells.has(i)) seen.deg3++;
  }
  // くろの まっすぐ・しろの 曲がり
  for (let i = 0; i < g.N; i++) {
    const k = def.cells[i]!;
    if (k === 'b') {
      const st = new Int8Array(g.E);
      const [a, b] = [g.ed[i * 4]!, g.ed[i * 4 + 1]!];
      if (a >= 0 && b >= 0) {
        st[a] = 1;
        st[b] = 1;
        if (errorsOf(P, st).cells.has(i)) seen.blackStraight++;
      }
    }
    if (k === 'w') {
      const st = new Int8Array(g.E);
      const [a, b] = [g.ed[i * 4]!, g.ed[i * 4 + 2]!];
      if (a >= 0 && b >= 0) {
        st[a] = 1;
        st[b] = 1;
        if (errorsOf(P, st).cells.has(i)) seen.whiteBend++;
      }
    }
  }
  // 小さな 輪（2×2）が とじて 他の 辺が ある
  {
    const st = sol.slice();
    st.fill(0);
    const n = def.n;
    const e1 = 0; // H(0,0)
    const e2 = n - 1 + 0; // H(1,0)
    const v1 = g.nH + 0; // V(0,0)
    const v2 = g.nH + 1; // V(0,1)
    for (const e of [e1, e2, v1, v2]) st[e] = 1;
    st[2] = 1;
    if (errorsOf(P, st).cells.has(0)) seen.smallLoop++;
  }
  console.log(`違反を 赤に: 次数 3 → ${seen.deg3}、くろが まっすぐ → ${seen.blackStraight}、しろが 曲がる → ${seen.whiteBend}、小さな 輪 → ${seen.smallLoop}`);
  if (!seen.deg3 || !seen.blackStraight || !seen.whiteBend || !seen.smallLoop) ng('違反を 赤に できない');
}

void ALL_RULES;
console.log(`\n${fails ? `×× 失敗 ${fails} 件` : 'すべて OK'}（${((Date.now() - t00) / 1000).toFixed(1)} 秒）`);
const slow = rows.slice().sort((a, b) => b.ms - a.ms).slice(0, 3);
console.log(`遅い 面: ${slow.map((r) => `${r.id} ${r.ms}ms`).join(' / ')}`);
process.exit(fails ? 1 : 0);
