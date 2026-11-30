// タッチ判定の 数値（常設）。ブラウザなしで 速く 測る（src/ui/touch.ts と 同じ 関数）。 Playwright の touch-audit.mjs で 実機エミュレーションを 確かめる。
//   node --experimental-strip-types scripts/touch-sim.ts [naive|old|new] [N]
// ぶれモデル（仮定）: 狙いの ずれ ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）。盤は 幅 320px に おさまる 大きさ。
import { Stroke, TUNES, type Env, type Tune } from '../src/ui/touch.ts';

const mulberry = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export function measure(n: number, t: number, tune: Tune, sigma: number, N: number): { tap: [number, number, number]; drag: number } {
  const nH = n * (n - 1), E = 2 * nH;
  const ends = (e: number): [number, number] => { if (e < nH) { const r = Math.floor(e / (n - 1)), c = e % (n - 1); return [r * n + c, r * n + c + 1]; } const k = e - nH, r = Math.floor(k / n), c = k % n; return [r * n + c, (r + 1) * n + c]; };
  const idx = new Map<string, number>();
  for (let e = 0; e < E; e++) { const [a, b] = ends(e); idx.set(`${a},${b}`, e); idx.set(`${b},${a}`, e); }
  const centre = (i: number): [number, number] => [((i % n) + 0.5) * t, (Math.floor(i / n) + 0.5) * t];
  const run = (pts: [number, number][], r: () => number, st: Int8Array): number => {
    const env: Env = { t, n, tune, edgeBetween: (a, b) => idx.get(`${a},${b}`) ?? -1, get: (e) => st[e]!, set: (e, v) => { st[e] = v; } };
    const rho = 0.8, k = Math.sqrt(1 - rho * rho);
    let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
    const s = new Stroke(env, pts[0]![0] + zx, pts[0]![1] + zy);
    const trace: number[][] = [[zx, zy]];
    let lx = pts[0]![0] + zx, ly = pts[0]![1] + zy;
    for (const [px, py] of pts.slice(1)) { zx = rho * zx + k * sigma * gauss(r); zy = rho * zy + k * sigma * gauss(r); lx = px + zx; ly = py + zy; trace.push([zx, zy]); s.move(lx, ly); }
    (globalThis as any).__trace = trace;
    return s.up(lx, ly);
  };
  let r = mulberry(1234 + sigma), ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    const tg = Math.floor(r() * E);
    const [a1, b1] = ends(tg), A = centre(a1), B = centre(b1);
    const m: [number, number] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const st = new Int8Array(E);
    const e = run([m, ...Array(6).fill(m)], r, st);
    const on = st.reduce((s, v, i) => (v ? s.concat(i) : s), [] as number[]);
    let result: number[] = on.slice();
    if (e >= 0) result = [e]; // タップは その 辺を 切りかえる
    if (result.length === 1 && result[0] === tg) ok++; else if (!result.length) none++; else wrong++;
  }
  r = mulberry(99 + sigma);
  let bad = 0;
  for (let a = 0; a < N; a++) {
    const row = 1 + Math.floor(r() * (n - 2)), col = Math.floor(r() * (n - 2));
    const horiz = r() < 0.5;
    const A = horiz ? row * n + col : col * n + row, step = horiz ? 1 : n;
    const want = [idx.get(`${A},${A + step}`)!, idx.get(`${A + step},${A + 2 * step}`)!].sort((x, y) => x - y);
    const pa = centre(A), pc = centre(A + 2 * step);
    const pts: [number, number][] = [];
    for (let k = 0; k <= 8; k++) pts.push([pa[0] + ((pc[0] - pa[0]) * k) / 8, pa[1] + ((pc[1] - pa[1]) * k) / 8]);
    const st = new Int8Array(E);
    run(pts, r, st);
    const on = st.reduce((s, v, i) => (v ? s.concat(i) : s), [] as number[]);
    if (JSON.stringify(on) !== JSON.stringify(want)) { bad++; if (process.env.DBG && bad < 8) console.log(JSON.stringify({ A, step, want, on, tr: ((globalThis as any).__trace as number[][]).map((p) => p.map((v) => Math.round(v)).join(',')).join(' ') })); }
  }
  return { tap: [+(100 * ok / N).toFixed(1), +(100 * wrong / N).toFixed(1), +(100 * none / N).toFixed(1)], drag: +(100 * bad / N).toFixed(1) };
}
if (process.argv[1]?.endsWith('touch-sim.ts')) {
  const [mode = 'new', N = '20000'] = process.argv.slice(2);
  console.log(`方式 ${mode}（タップ: 正解/誤爆/不発 %、なぞり: 失敗 %）`);
  for (const [n, W] of [[5, 316], [6, 316], [7, 316], [8, 316]] as const) {
    const t = Math.floor(W / n);
    for (const sigma of [5, 7]) { const m = measure(n, t, TUNES[mode]!, sigma, +N); console.log(`${n}×${n} t=${t} σ=${sigma}  ${m.tap.join(' / ')}  なぞり ${m.drag}`); }
  }
}
