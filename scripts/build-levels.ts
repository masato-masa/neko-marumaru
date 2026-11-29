// 面を 作って src/levels.json に 書く。  npm run levels   （引数 1〜8: そのワールドだけ → scripts/lv-w<n>.tmp.json / combine: 合わせて levels.json）
// 面の番号（ワールド・面）→ 種 → 同じ 面。 ランダムな 輪を 作り、しるし（くろだま・しろだま…）を 手筋で 解ける まま すこしずつ 抜く。
import { readFileSync, writeFileSync } from 'node:fs';
import { RULES, RULE_BY_ID, R, levelAllow, humanSolve, puzOf, randomRate, solveAll, WORLD_TEXT, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';
import { genOne } from './gen-core.ts';
import { PLAN } from './plan.ts';

const K = Number(process.env.K ?? 24);
const MAX_TRY = Number(process.env.MAX_TRY ?? 6000);

export function allowFor(w: number, l: number): number {
  return levelAllow(w, l);
}
export function hardOf(P: ReturnType<typeof puzOf>, allow: number): number {
  const h = humanSolve(P, allow);
  let s = 0;
  for (const [r, c] of Object.entries(h.used)) s += RULE_BY_ID[Number(r)]!.w * c;
  return s;
}

interface Cand {
  def: Omit<LevelDef, 'id'>;
}
function makeLevel(w: number, l: number): LevelDef {
  const plan = PLAN[w]!;
  const n = plan.sizes[l]!;
  const allow = allowFor(w, l);
  const need = plan.need[l];
  const target = Math.max(4, Math.round(plan.dens[l]! * n * n));
  const cands: Cand[] = [];
  for (let attempt = 0; attempt < MAX_TRY && cands.length < K; attempt++) {
    const rnd = mulberry32(hash2(w * 10 + l + 1, attempt));
    const g = genOne(rnd, { n, kinds: plan.kinds, allow, minLoop: plan.minLoop, target, newKind: plan.newKind });
    if (!g) continue;
    const P = puzOf({ n, cells: g.cells });
    // その 面で 要る 手筋: それを 外すと 解けない
    if (need !== undefined && humanSolve(P, allow & ~(1 << need)).solved) continue;
    // ためしてみるを 使わない 面では 使わずに 解ける ことは genOne が 保証。使う面は need で 保証。
    // 新しい しるしは どの 面にも 入れる
    if (plan.newKind && !g.cells.includes(plan.newKind)) continue;
    if (w === 2 && l === 0 && !hasPair(g.cells, n)) continue;
    const h = humanSolve(P, allow);
    if (!h.solved) continue;
    const s = solveAll(P, 2);
    if (s.count !== 1) continue;
    const hard = hardOf(P, allow);
    cands.push({ def: { n, cells: g.cells, sol: g.sol, use: Object.keys(h.used).map(Number), hard: +hard.toFixed(2), rate: +randomRate(n, g.cells).toFixed(3) } });
  }
  if (!cands.length) throw new Error(`面を 作れなかった: ${w + 1}-${l + 1}`);
  cands.sort((a, b) => a.def.hard - b.def.hard);
  return { id: `${w + 1}-${l + 1}`, ...cands[0]!.def, _pool: cands.map((c) => c.def) } as unknown as LevelDef;
}
function hasPair(cells: string, n: number): boolean {
  for (let i = 0; i < n * n; i++) {
    if (cells[i] !== 'b') continue;
    if (i % n < n - 1 && cells[i + 1] === 'b') return true;
    if (i + n < n * n && cells[i + n] === 'b') return true;
  }
  return false;
}

/** でたらめ成功率（log10）の めやす。全 40 面で 一直線に 下げる（重み。条件では 縛らない）。 */
export const rateTarget = (w: number, l: number): number => -0.2 - 0.145 * (w * 5 + l);

/** ワールドを 作る。候補の 中から、でたらめ成功率が めやすに いちばん ちかい ものを えらぶ。 */
export function makeWorld(w: number): { name: string; levels: LevelDef[] } {
  const levels: LevelDef[] = [];
  for (let l = 0; l < 5; l++) {
    const lv = makeLevel(w, l) as LevelDef & { _pool: Omit<LevelDef, 'id'>[] };
    const tgt = rateTarget(w, l);
    const pool = lv._pool.slice().sort((a, b) => Math.abs(a.rate - tgt) - Math.abs(b.rate - tgt) || a.hard - b.hard);
    const pick = pool[0]!;
    levels.push({ id: lv.id, ...pick });
    console.error(`${lv.id} n=${pick.n} clues=${[...pick.cells].filter((c) => c !== '.').length} hard=${pick.hard} rate=${pick.rate} (めやす ${tgt.toFixed(2)}) use=${pick.use.map((r) => RULE_BY_ID[r]!.name).join('/')} (候補 ${pool.length})`);
  }
  return { name: WORLD_TEXT[w]!.name, levels };
}

const arg = process.argv[2];
if (arg === 'combine') {
  const all = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => JSON.parse(readFileSync(new URL(`./lv-w${w}.tmp.json`, import.meta.url), 'utf8')));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(all));
  console.log('levels.json 書きました');
} else if (arg) {
  const w = Number(arg) - 1;
  writeFileSync(new URL(`./lv-w${arg}.tmp.json`, import.meta.url), JSON.stringify(makeWorld(w)));
} else {
  const all = Array.from({ length: 8 }, (_, w) => makeWorld(w));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(all));
  console.log('levels.json 書きました');
}
void RULES;
void R;
