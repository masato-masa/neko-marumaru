# ねこのまるまる（neko-marumaru）

ましゅ（たまを通る輪）系パズル（全 40 面・8 ワールド）。仕様・検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 面は `npm run levels` で作る（`scripts/build-levels.ts` → `src/levels.json`。設計図は `scripts/plan.ts`）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 論理は `src/logic.ts`（実装 A）、独立の検算は `scripts/audit.ts`（実装 B）。
- 保存キーの接頭辞は `marumaru:`。公開は `npm run deploy`（gh-pages）。
- 絵はすべてコード製の SVG（`src/ui/art.ts`）。画像ファイルは持たない。
