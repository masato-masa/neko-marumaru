// 320px タッチの 誤爆を 測る（常設の 監査）。
//   node scripts/touch-audit.mjs <url> [面] [回数]   例: node scripts/touch-audit.mjs http://localhost:5413 8-3 300
//   NAIVE=1 を つけると ?naive（最初の 素朴な 方式）を 測る。
// ぶれモデル（仮定）: 狙いの ずれ z0 ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）に ゆれて 離す。
//   タップ: 辺の まんなかを 狙って タップ → その 辺だけが 線に なったか（誤爆 = 別の 辺が 変わった、不発 = 何も 変わらない）
//   なぞり: 点から 点へ 3 マス なぞる → 線が ちょうど その 2 本に なったか（余分・不足 = 誤り）
import { launch } from './pw.mjs';
const [url = 'http://localhost:5413', id = '8-3', count = '300'] = process.argv.slice(2);
const SIGMAS = (process.env.SIGMAS ?? '5,7').split(',').map(Number);
const q = process.env.NAIVE ? 'naive&mute' : 'mute';
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
await pg.goto(`${url}/?${q}#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('marumaru:v1', JSON.stringify(d)); localStorage.removeItem('marumaru:save:v1'); });
await pg.goto(`${url}/?${q}#/play/${id}`);
await pg.reload();
await pg.waitForSelector('.board');
await pg.waitForTimeout(400);
const cdp = await ctx.newCDPSession(pg);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const geo = await pg.evaluate(() => { const bd = document.querySelector('.board'), r = bd.getBoundingClientRect(); return { x: r.left, y: r.top, t: +bd.dataset.t, n: +bd.dataset.n }; });
const { n, t } = geo;
const nH = n * (n - 1);
const ends = (e) => {
  if (e < nH) { const r = Math.floor(e / (n - 1)), c = e % (n - 1); return [r * n + c, r * n + c + 1]; }
  const k = e - nH, r = Math.floor(k / n), c = k % n; return [r * n + c, (r + 1) * n + c];
};
const centre = (i) => [geo.x + ((i % n) + 0.5) * t, geo.y + (Math.floor(i / n) + 0.5) * t];
const mid = (e) => { const [a, c] = ends(e); const A = centre(a), C = centre(c); return [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2]; };
const state = () => pg.evaluate(() => ({ on: [...document.querySelectorAll('[data-role=edge-on]')].map((e) => +e.dataset.e).sort((a, b) => a - b), x: [...document.querySelectorAll('[data-role=edge-x]')].map((e) => +e.dataset.e).sort((a, b) => a - b) }));
const undo = async () => {
  const u = await pg.evaluate(() => { const e = document.querySelector('.undo-btn'); const r = e.getBoundingClientRect(); return { dis: e.disabled, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!u.dis) { await touch('touchStart', u.x, u.y); await touch('touchEnd'); await pg.waitForTimeout(8); }
};
const gesture = async (pts, sigma, r) => {
  const rho = 0.8, k = Math.sqrt(1 - rho * rho);
  let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
  await touch('touchStart', pts[0][0] + zx, pts[0][1] + zy);
  for (const [px, py] of pts.slice(1)) { zx = rho * zx + k * sigma * gauss(r); zy = rho * zy + k * sigma * gauss(r); await touch('touchMove', px + zx, py + zy); }
  await touch('touchEnd', 0, 0);
};
const out = { id, n, t, naive: !!process.env.NAIVE, tap: {}, drag: {} };
const E = 2 * nH;
for (const sigma of SIGMAS) {
  const r = mulberry(1234 + sigma);
  let ok = 0, wrong = 0, none = 0;
  const N = +count;
  for (let a = 0; a < N; a++) {
    const tg = Math.floor(r() * E);
    const [mx, my] = mid(tg);
    await gesture([[mx, my], ...Array(6).fill([mx, my])], sigma, r);
    await pg.waitForTimeout(6);
    const s = await state();
    if (s.on.length === 1 && s.on[0] === tg && !s.x.length) ok++; else if (!s.on.length && !s.x.length) none++; else wrong++;
    await undo();
  }
  out.tap[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
}
// なぞり: 点 A → B → C（まっすぐ 2 本）
for (const sigma of SIGMAS) {
  const r = mulberry(99 + sigma);
  let ok = 0, bad = 0;
  const N = +count;
  for (let a = 0; a < N; a++) {
    const row = 1 + Math.floor(r() * (n - 2)), col = Math.floor(r() * (n - 2));
    const horiz = r() < 0.5;
    const A = horiz ? row * n + col : col * n + row;
    const step = horiz ? 1 : n;
    const Bn = A + step, Cn = A + 2 * step;
    const want = [];
    for (const [p, q2] of [[A, Bn], [Bn, Cn]]) for (let e = 0; e < E; e++) { const [x, y] = ends(e); if (x === p && y === q2) want.push(e); }
    want.sort((x, y) => x - y);
    const pa = centre(A), pc = centre(Cn);
    const pts = [];
    for (let k = 0; k <= 8; k++) pts.push([pa[0] + ((pc[0] - pa[0]) * k) / 8, pa[1] + ((pc[1] - pa[1]) * k) / 8]);
    await gesture(pts, sigma, r);
    await pg.waitForTimeout(6);
    const s = await state();
    if (JSON.stringify(s.on) === JSON.stringify(want) && !s.x.length) ok++; else bad++;
    await undo();
  }
  out.drag[sigma] = { N, ok, bad, badPct: +(100 * bad / N).toFixed(1) };
}
console.log(JSON.stringify(out));
await b.close();
