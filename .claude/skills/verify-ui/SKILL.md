---
name: verify-ui
description: DotNib の UI を実ブラウザ（headless Chromium）で操作し、描画結果とスクリーンショットを確認する。src/components や src/store を変更したとき、各フェーズの完了確認、見た目の不具合調査で使う。
---

# UI の動作確認

1. ビルドして、別ポートでバックグラウンド配信する: `nix run .#build && nix run .#preview -- --port 5199 --strictPort`
   - ユーザーが `nix run .#dev` を使用中だと、Vite のロックにより 2 つ目の dev サーバーは起動できない。使用中のサーバーは止めないこと。
   - コードを変更したら `nix run .#build` をやり直す。
2. シナリオを実行する。出力先はリポジトリの外（scratchpad など）にする。

   ```sh
   nix run .#verify-ui -- .claude/skills/verify-ui/scenarios/<シナリオ>.mjs <出力先> http://localhost:5199
   ```

3. 出力された PNG を Read で開き、線の太さ・端の形・グリッドとの一致を目で確認する。
4. 自分で起動した配信サーバーを止める。

`FAIL` の項目、ブラウザの例外、`console.error` のいずれかがあれば終了コードは 1 になる。

## シナリオの追加

機能を追加したら `scenarios/` に `export default async function (page)` を書く。既存のシナリオは回帰確認として残す。

`page` で使えるもの:

- `clickDot(x, y, button?)` / `hoverDot(x, y)`: グリッド座標で操作
- `dragDot(x0, y0, x1, y1, modifiers?)` / `doubleClickDot(x, y)` / `reload()`
- `click(name)`: 表示テキストか `aria-label` の一致で要素をクリック
- `key(key, modifiers?)`: キー入力（2 = Ctrl、8 = Shift、10 = Ctrl+Shift）
- `evaluate(js)`: ページ内で式を評価
- `expect(label, actual, expected)`: 結果の照合
- `screenshot(name)`: `<出力先>/<name>.png` に保存
- `send(method, params)`: CDP を直接呼ぶ / `outDir`: 出力先の絶対パス
