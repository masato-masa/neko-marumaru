import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { WORLD_TEXT, errorsOf, hintFor, isSolved, levelAllow, puzOf, tipFor, type Errs, type Hint } from '../../logic.ts';
import { LINE, pieceSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { Stroke, type Env } from '../touch.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 84; // 1 マスの最大（px）
const MIN_T = 26;
const SVGNS = 'http://www.w3.org/2000/svg';
export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const n = level.n;
  const wi = worldIndexOf(level.id);
  const li = Number(level.id.split('-')[1]) - 1;
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const P = puzOf(level);
  const g = P.g;
  const allow = levelAllow(wi, li);

  // ---- 状態 ----
  let st = new Int8Array(g.E);
  let undoStack: Uint8Array[] = [];
  let stash: { cur: Uint8Array; undo: Uint8Array[] } | null = null;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintStage = 1; // 1 = どの あたりか だけ、2 = 答えの 辺まで
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let t = 40;
  let errs: Errs = { edges: new Set(), cells: new Set() };
  const saved = deps.store.progress(level.id);
  if (saved && saved.s.length === g.E) {
    for (let e = 0; e < g.E; e++) st[e] = Number(saved.s[e]);
    hintsUsed = saved.h;
  }
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">${n}×${n}</span><span class="stat-num world-n">${WORLD_TEXT[wi]!.name}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。線をなぞってひく。辺をタップで線・×・なし"></svg></div><p class="msg" aria-live="polite"></p></div>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">輪ができた！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel2: string): T => root.querySelector<T>(sel2)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → 線 → だま → まちがい → ヒント
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gLine = mk('g', { class: 'l-line', 'pointer-events': 'none' }, board);
  const gPc = mk('g', { class: 'l-pc', 'pointer-events': 'none' }, board);
  const gErr = mk('g', { class: 'l-err', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);
  const cx = (i: number): number => (i % n + 0.5) * t;
  const cy = (i: number): number => (Math.floor(i / n) + 0.5) * t;

  // ---- 描く ----
  const drawFloor = (): void => {
    gBg.replaceChildren();
    mk('rect', { x: 0, y: 0, width: n * t, height: n * t, fill: '#e8dcc0' }, gBg);
    for (let i = 0; i < g.N; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.14), fill: (r + c) % 2 ? '#f0e6cf' : '#f7f0de', 'data-role': 'floor', 'data-cell': i }, gBg);
      if (P.cells[i] === '.') mk('circle', { cx: cx(i), cy: cy(i), r: Math.max(1.8, t * 0.055), fill: '#d9ccaa' }, gBg);
    }
  };
  const drawPieces = (): void => {
    gPc.replaceChildren();
    for (let i = 0; i < g.N; i++) {
      const k = P.cells[i]!;
      if (k === '.') continue;
      const s = t * (k === 'x' ? 0.92 : 0.86);
      const inner = pieceSvg(k, 'pc-art').replace('<svg ', `<svg width="${s}" height="${s}" x="${cx(i) - s / 2}" y="${cy(i) - s / 2}" `);
      const grp = mk('g', { class: 'pc', 'data-role': `piece-${k}`, 'data-cell': i }, gPc);
      grp.innerHTML = `<g class="pc-in">${inner}</g>`;
    }
  };
  const drawLines = (): void => {
    gLine.replaceChildren();
    const w = Math.max(5, t * 0.2);
    for (let e = 0; e < g.E; e++) {
      const s = st[e]!;
      if (!s) continue;
      const a = g.a[e]!;
      const b = g.b[e]!;
      if (s === 1) {
        const bad = errs.edges.has(e);
        mk('line', { x1: cx(a), y1: cy(a), x2: cx(b), y2: cy(b), stroke: cleared ? '#f3b72f' : bad ? '#d12f3a' : LINE, 'stroke-width': w, 'stroke-linecap': 'round', 'data-role': 'edge-on', 'data-e': e, class: 'ln' }, gLine);
      } else {
        const mx = (cx(a) + cx(b)) / 2;
        const my = (cy(a) + cy(b)) / 2;
        const s2 = Math.max(4, t * 0.13);
        mk('path', { d: `M${mx - s2} ${my - s2} l${2 * s2} ${2 * s2} M${mx + s2} ${my - s2} l${-2 * s2} ${2 * s2}`, stroke: '#a99089', 'stroke-width': Math.max(2.2, t * 0.07), 'stroke-linecap': 'round', fill: 'none', 'data-role': 'edge-x', 'data-e': e }, gLine);
      }
    }
  };
  const drawErrors = (): void => {
    gErr.replaceChildren();
    for (const i of errs.cells) mk('circle', { cx: cx(i), cy: cy(i), r: t * 0.46, fill: '#e5484d', 'fill-opacity': 0.14, stroke: '#d12f3a', 'stroke-width': 2.6, class: 'err-in', 'data-role': 'err', 'data-cell': i }, gErr);
  };
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gHint.replaceChildren();
  };
  const drawHint = (): void => {
    gHint.replaceChildren();
    const h = curHint;
    if (!h || h.kind === 'done') return;
    const col = '#ff9d2e';
    if (h.kind === 'mistake') {
      for (const e of h.edges) {
        const a = g.a[e]!;
        const b = g.b[e]!;
        mk('line', { x1: cx(a), y1: cy(a), x2: cx(b), y2: cy(b), stroke: col, 'stroke-width': Math.max(8, t * 0.3), 'stroke-linecap': 'round', 'stroke-opacity': 0.55, class: 'hint-ring', 'data-role': 'hint-mistake', 'data-e': e }, gHint);
      }
      return;
    }
    for (const c of h.cells) mk('circle', { cx: cx(c), cy: cy(c), r: t * 0.47, fill: 'none', stroke: col, 'stroke-width': 2.6, 'stroke-dasharray': '6 5', class: 'hint-ring', 'data-role': 'hint-why', 'data-cell': c }, gHint);
    if (hintStage < 2) return;
    for (const m of h.edges) {
      const a = g.a[m.e]!;
      const b = g.b[m.e]!;
      if (m.v === 1) mk('line', { x1: cx(a), y1: cy(a), x2: cx(b), y2: cy(b), stroke: col, 'stroke-width': Math.max(8, t * 0.3), 'stroke-linecap': 'round', 'stroke-opacity': 0.6, class: 'hint-ring', 'data-role': 'hint-edge', 'data-e': m.e }, gHint);
      else {
        const mx = (cx(a) + cx(b)) / 2;
        const my = (cy(a) + cy(b)) / 2;
        const s2 = Math.max(5, t * 0.16);
        mk('path', { d: `M${mx - s2} ${my - s2} l${2 * s2} ${2 * s2} M${mx + s2} ${my - s2} l${-2 * s2} ${2 * s2}`, stroke: col, 'stroke-width': 3.4, 'stroke-linecap': 'round', fill: 'none', class: 'hint-ring', 'data-role': 'hint-x', 'data-e': m.e }, gHint);
      }
    }
  };
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight - msgEl.offsetHeight - 8;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w, h) / n)));
    const size = n * t;
    stage.style.width = `${size}px`;
    stage.style.height = `${size}px`;
    board.setAttribute('width', String(size));
    board.setAttribute('height', String(size));
    board.setAttribute('viewBox', `0 0 ${size} ${size}`);
    board.dataset.t = String(t);
    board.dataset.n = String(n);
    drawFloor();
    drawPieces();
    redraw();
  };
  const redraw = (): void => {
    drawLines();
    drawErrors();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => tipFor(wi, li, level.use);
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const refresh = (): void => {
    errs = errorsOf(P, st);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    redraw();
  };
  const persist = (): void => {
    if (cleared) return;
    if (st.every((v) => v === 0) && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: Array.from(st).join(''), h: hintsUsed });
  };
  const pieceHop = (): void => {
    let k = 0;
    for (const grp of Array.from(gPc.querySelectorAll<SVGGElement>('.pc-in'))) {
      grp.classList.add('win');
      grp.style.setProperty('--wd', `${(k++ % 8) * 60 + 300}ms`);
    }
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    pieceHop();
    later(() => sfx.clear(), noMotion ? 0 : 400);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '輪ができたよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1400);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push(st.slice() as unknown as Uint8Array);
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
  };
  const afterEdit = (kind: 'line' | 'erase' | 'mark'): void => {
    const eb = errs.edges.size + errs.cells.size;
    refresh();
    persist();
    if (isSolved(P, st)) {
      win();
      return;
    }
    if (kind === 'line') sfx.line(Array.from(st).filter((v) => v === 1).length);
    else if (kind === 'mark') sfx.mark();
    else sfx.erase();
    const now = errs.edges.size + errs.cells.size;
    if (now) {
      if (now > eb || !msgEl.classList.contains('note')) {
        setMsg('ルールに合わないところがあるよ（赤いところ）', true);
        if (now > eb) sfx.wrong();
      }
    } else if (msgEl.classList.contains('note')) setMsg(baseMsg());
  };

  // ---- ポインタ ----（判定は ui/touch.ts。測定は scripts/touch-sim.ts）
  let stroke: Stroke | null = null;
  let downId = -1;
  let snapped = false;
  const env: Env = {
    t: 40,
    n,
    edgeBetween: (a, b) => {
      for (let d = 0; d < 4; d++) if (g.nb[a * 4 + d] === b) return g.ed[a * 4 + d]!;
      return -1;
    },
    get: (e) => st[e]!,
    set: (e, v) => {
      if (cleared) return;
      if (!snapped) {
        if (curHint) clearHint();
        snap();
        snapped = true;
      }
      st[e] = v;
      afterEdit(v ? 'line' : 'erase');
    },
  };
  const local = (ev: PointerEvent): [number, number] => {
    const r = board.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || stroke || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    env.t = t;
    const [x, y] = local(ev);
    stroke = new Stroke(env, x, y);
    downId = ev.pointerId;
    snapped = false;
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
  };
  const onMove = (ev: PointerEvent): void => {
    const d = stroke;
    if (!d || ev.pointerId !== downId || cleared) return;
    const evs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    for (const e2 of evs.length ? evs : [ev]) {
      const [x, y] = local(e2);
      d.move(x, y);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = stroke;
    if (!d || ev.pointerId !== downId) return;
    stroke = null;
    const [x, y] = local(ev);
    const e = cleared ? -1 : d.up(x, y);
    if (e < 0) return;
    if (curHint) clearHint();
    snap();
    st[e] = ((st[e]! + 1) % 3) as 0 | 1 | 2;
    afterEdit(st[e] === 1 ? 'line' : st[e] === 2 ? 'mark' : 'erase');
  };
  const onCancel = (ev: PointerEvent): void => {
    if (stroke && ev.pointerId === downId) stroke = null;
  };

  const restore = (s2: Uint8Array): void => {
    st = Int8Array.from(s2);
    refresh();
    persist();
    if (errs.cells.size) setMsg('ルールに合わないところがあるよ（赤いところ）', true);
    else setMsg(baseMsg());
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restore(undoStack.pop()!);
    else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.cur);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (st.every((v) => v === 0)) return;
    stash = { cur: st.slice() as unknown as Uint8Array, undo: undoStack };
    undoStack = [];
    sfx.back();
    restore(new Uint8Array(g.E));
  };
  const armHint = (): void => {
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 12000);
  };
  // ヒントは 2 段。1 回目 = どの あたりを 見るか と 手筋の 名前、もう 1 回 おすと 答えの 辺。2 段目は ヒントの 数に 数えない。
  const doHint = (): void => {
    if (cleared) return;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      hintStage = 2;
      sfx.hint();
      setMsg(`${curHint.name} ― ${curHint.text}`, true);
      drawHint();
      armHint();
      return;
    }
    clearHint();
    const h = hintFor(P, st, level.sol, allow);
    if (h.kind === 'done') return;
    sfx.hint();
    hintsUsed++;
    curHint = h;
    hintStage = h.kind === 'move' && h.rule >= 0 ? 1 : 2;
    if (h.kind === 'move') setMsg(hintStage === 1 ? `手筋「${h.name}」が使えるところがあるよ（オレンジの輪）。もう一度押すと答え` : `${h.name} ― ${h.text}`, true);
    else setMsg(h.text, true);
    drawHint();
    persist();
    armHint();
  };

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (!(ev.target as HTMLElement).closest('.undo-btn') || undoBtn.disabled) return;
    holdRepeat = false;
    stopHold();
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.undo-btn') && holdRepeat) {
      holdRepeat = false;
      return;
    }
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (document.querySelector('.overlay:not([hidden]):not(.game-message)') || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'z') undo();
  };

  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onHoldDown);
  root.addEventListener('pointerup', stopHold);
  root.addEventListener('pointercancel', stopHold);
  document.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  layout();
  errs = errorsOf(P, st);
  refresh();
  setMsg(baseMsg());
  if (isSolved(P, st)) {
    // 保存から 戻した 時点で できて いる ことは ない（できた 時点で 保存は 消える）が 念のため
    deps.store.dropSave(level.id);
  }

  return () => {
    disposed = true;
    stopHold();
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onHoldDown);
    root.removeEventListener('pointerup', stopHold);
    root.removeEventListener('pointercancel', stopHold);
  };
}
