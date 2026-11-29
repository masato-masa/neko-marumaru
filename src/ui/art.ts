// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// 白だま・黒だま = 耳のある まるい 猫の 顔。色だけに 頼らず、白は「まっすぐ（横線の 目）」、黒は「曲がる（丸い 目）」でも 区別できる。

const INK = '#3b2a3c';
export const LINE = '#e8845a'; // 道の 色（しっぽの だいだい）
const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

export function whiteBody(): string {
  return (
    `<path d="M18 40 L22 8 L46 22 Z M82 40 L78 8 L54 22 Z" fill="#fffdf8" stroke="#6d5a78" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M25 30 L26 17 L38 24 Z M75 30 L74 17 L62 24 Z" fill="#ffc6cf" />` +
    `<circle cx="50" cy="54" r="40" fill="#fffdf8" stroke="#6d5a78" stroke-width="5" />` +
    `<path d="M30 52 h14 M56 52 h14" stroke="${INK}" stroke-width="5" stroke-linecap="round" />` +
    `<path d="M45 64 h10 l-5 6 z" fill="#f08aa0" />`
  );
}
export function blackBody(): string {
  return (
    `<path d="M18 40 L22 8 L46 22 Z M82 40 L78 8 L54 22 Z" fill="#3b2a3c" stroke="#1f1520" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M25 30 L26 17 L38 24 Z M75 30 L74 17 L62 24 Z" fill="#8a5a78" />` +
    `<circle cx="50" cy="54" r="40" fill="#3b2a3c" stroke="#1f1520" stroke-width="5" />` +
    `<circle cx="37" cy="52" r="6.5" fill="#fff8e0" /><circle cx="63" cy="52" r="6.5" fill="#fff8e0" />` +
    `<circle cx="37" cy="52" r="3" fill="${INK}" /><circle cx="63" cy="52" r="3" fill="${INK}" />` +
    `<path d="M45 64 h10 l-5 6 z" fill="#f08aa0" />`
  );
}
export function rockBody(): string {
  return (
    `<path d="M14 78 Q8 52 26 36 Q42 18 62 26 Q88 32 88 58 Q92 78 74 82 Z" fill="#9b948f" stroke="#6b6560" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M32 44 Q42 36 54 38 M52 66 Q64 60 72 66" fill="none" stroke="#7d7772" stroke-width="3.5" stroke-linecap="round" />`
  );
}
export function fishBody(): string {
  return (
    `<path d="M14 50 Q34 22 62 34 Q74 40 80 50 Q74 60 62 66 Q34 78 14 50 Z" fill="#7fc4e8" stroke="#3b7fa6" stroke-width="4.5" stroke-linejoin="round" />` +
    `<path d="M78 50 L94 34 L94 66 Z" fill="#7fc4e8" stroke="#3b7fa6" stroke-width="4.5" stroke-linejoin="round" />` +
    `<circle cx="34" cy="46" r="4" fill="${INK}" /><path d="M48 38 Q54 50 48 62" fill="none" stroke="#3b7fa6" stroke-width="3" stroke-linecap="round" />`
  );
}
export function magariBody(): string {
  return (
    `<circle cx="50" cy="50" r="40" fill="#ece6fb" stroke="#9179d1" stroke-width="5" />` +
    `<path d="M32 28 V62 Q32 70 40 70 H68" fill="none" stroke="#6b55b8" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M60 58 L72 70 L60 82" fill="none" stroke="#6b55b8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />`
  );
}
export const pieceSvg = (kind: string, cls = 'pc-art'): string => {
  const body = kind === 'w' ? whiteBody() : kind === 'b' ? blackBody() : kind === 'x' ? rockBody() : kind === 'f' ? fishBody() : kind === 'm' ? magariBody() : '';
  return body ? wrap(body, cls) : '';
};

/** あそびかた用: 4×4 の 小さな 例（くろ・しろ の 通りかた） */
export function demoSvg(): string {
  const s = 30;
  const o0 = 20;
  const P = (r: number, c: number): [number, number] => [o0 + c * s, o0 + r * s];
  const path = [[0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [1, 1], [1, 0], [0, 0]];
  void path;
  const pts: [number, number][] = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${P(p[0], p[1]).join(' ')}`).join(' ') + ' Z';
  let o = `<rect x="2" y="2" width="116" height="116" rx="12" fill="#f3ead4" stroke="#d4c6a4" stroke-width="2" />`;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o += `<circle cx="${P(r, c)[0]}" cy="${P(r, c)[1]}" r="2" fill="#d4c6a4" />`;
  o += `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />`;
  const put = (r: number, c: number, body: string): void => {
    const [x, y] = P(r, c);
    o += `<g transform="translate(${x - 13} ${y - 13}) scale(.26)">${body}</g>`;
  };
  put(0, 0, blackBody());
  put(0, 1, whiteBody());
  put(2, 2, blackBody());
  put(1, 0, whiteBody());
  o = o.replace('viewBox', 'viewBox');
  return `<svg viewBox="0 0 120 100" class="demo" aria-hidden="true"><g transform="translate(15 5)">${o}</g></svg>`;
}

/** アプリアイコン: 輪と だま */
export function iconSvg(): string {
  let o = `<rect width="100" height="100" fill="#f6f5ef" />`;
  o += `<rect x="8" y="8" width="84" height="84" rx="18" fill="#f3ead4" stroke="#d4c6a4" stroke-width="4" />`;
  o += `<path d="M26 30 H66 Q76 30 76 40 V62 Q76 72 66 72 H34 Q24 72 24 62 V40 Q24 30 34 30 Z" fill="none" stroke="${LINE}" stroke-width="9" stroke-linejoin="round" />`;
  o += `<g transform="translate(14 17) scale(.24)">${blackBody()}</g>`;
  o += `<g transform="translate(52 59) scale(.24)">${whiteBody()}</g>`;
  o += `<g transform="translate(62 17) scale(.24)">${whiteBody()}</g>`;
  return o;
}

/** ホームの 絵: 輪を ひいた 盤と 猫。ゆらゆら（CSS） */
export function heroHtml(): string {
  let o = `<rect x="6" y="6" width="288" height="288" rx="26" fill="#f3ead4" stroke="#d4c6a4" stroke-width="6" />`;
  o += `<path d="M70 70 H190 Q230 70 230 110 V190 Q230 230 190 230 H110 Q70 230 70 190 V150 H130 V110 H70 Z" fill="none" stroke="${LINE}" stroke-width="16" stroke-linejoin="round" stroke-linecap="round" />`;
  const put = (x: number, y: number, body: string, k: number): void => {
    o += `<g class="hero-tw" style="animation-delay:${k * 0.35}s"><g transform="translate(${x - 28} ${y - 28}) scale(.56)">${body}</g></g>`;
  };
  put(70, 70, blackBody(), 0);
  put(150, 70, whiteBody(), 1);
  put(230, 150, whiteBody(), 2);
  put(150, 230, blackBody(), 3);
  return `<div class="hero" role="img" aria-label="だまを 通る 輪の 絵"><svg class="hero-svg" viewBox="0 0 300 300">${o}</svg></div>`;
}
