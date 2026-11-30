import { R } from '../src/logic.ts';

// 面の 設計図（build-levels と audit が 共有）。 1 ワールド = 5 面。
export interface Plan {
  sizes: number[]; // 盤の 大きさ（面ごと）
  kinds: string; // 使える しるし
  newKind?: string; // このワールドで あたらしい しるし
  need: Record<number, number>; // 面（0 始まり）→ その 面で なければ 解けない 手筋
  dens: number[]; // しるしの 数の めやす（盤の マス数に対する 割合）。これ以下まで 抜く（抜けない ときは そこで 止まる）
  minLoop: number; // 輪が 通る マスの 割合の 下限
  tryLevels?: number[]; // ためしてみるを 使う 面
}
export const PLAN: Plan[] = [
  { sizes: [5, 5, 5, 5, 6], kinds: 'bw', need: { 0: R.SHIRO }, dens: [0.5, 0.45, 0.4, 0.38, 0.36], minLoop: 0.5 },
  { sizes: [5, 6, 6, 6, 6], kinds: 'bw', need: { 0: R.KURO_WALL }, dens: [0.45, 0.4, 0.38, 0.36, 0.34], minLoop: 0.5 },
  { sizes: [6, 6, 6, 7, 7], kinds: 'bw', need: { 0: R.KURO_PAIR }, dens: [0.4, 0.38, 0.36, 0.34, 0.32], minLoop: 0.55 },
  { sizes: [6, 7, 7, 7, 7], kinds: 'bw', need: { 0: R.SHIRO_TRIO }, dens: [0.4, 0.36, 0.34, 0.32, 0.3], minLoop: 0.55 },
  { sizes: [7, 7, 7, 7, 7], kinds: 'bw', need: { 0: R.LOOP }, dens: [0.34, 0.32, 0.3, 0.29, 0.28], minLoop: 0.55 },
  { sizes: [7, 7, 8, 8, 8], kinds: 'bwx', newKind: 'x', need: { 0: R.ROCK }, dens: [0.26, 0.26, 0.3, 0.28, 0.26], minLoop: 0.45 },
  { sizes: [7, 8, 8, 8, 8], kinds: 'bwxf', newKind: 'f', need: { 0: R.FISH }, dens: [0.32, 0.3, 0.28, 0.26, 0.24], minLoop: 0.45 },
  { sizes: [8, 8, 8, 8, 8], kinds: 'bwxfm', newKind: 'm', need: { 0: R.MAGARI, 3: R.TRY, 4: R.TRY }, dens: [0.3, 0.28, 0.26, 0.24, 0.22], minLoop: 0.45, tryLevels: [3, 4] },
];
