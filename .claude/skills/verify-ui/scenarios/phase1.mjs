// Phase 1: スナップ、直線、M/CM ニブ、連続描画、Undo/Redo、SVG 書き出し
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const EXPORTED = `document.querySelector('textarea').value`;
const STROKES = `document.querySelectorAll('[data-testid=canvas] g[clip-path] > path').length`;

export default async function phase1(page) {
  const line = async (x0, y0, x1, y1) => {
    await page.clickDot(x0, y0);
    await page.clickDot(x1, y1);
  };

  // CM ニブで放射状の線（ドットから少しずらしてもスナップする）
  for (const [x, y] of [[8, 2], [12, 4], [14, 8], [12, 12], [8, 14], [4, 12], [2, 8], [4, 4]])
    await line(8.2, 7.8, x, y);
  page.expect('CM の線が 8 本', await page.evaluate(STROKES), 8);

  // M ニブの連続描画。同じ点の再クリックで終了する
  await page.key('1');
  await page.click('連続');
  for (const [x, y] of [[8, 2], [14, 8], [8, 14], [2, 8], [8, 2], [8, 2]]) await page.clickDot(x, y);
  page.expect('M の線が 4 本増える', await page.evaluate(STROKES), 12);
  await page.clickDot(1, 1);
  await page.clickDot(2, 1);
  await page.clickDot(2, 1, 'right');
  await page.hoverDot(5, 1);
  page.expect('右クリックで終了する', await page.evaluate(STROKES), 13);

  await page.key('z', 2);
  page.expect('Undo', await page.evaluate(STROKES), 12);
  await page.key('z', 10);
  page.expect('Redo', await page.evaluate(STROKES), 13);
  await page.key('z', 2);

  // 半マススナップとゴースト表示、Esc でキャンセル
  await page.click('1本ずつ');
  await page.key('2');
  await page.click('半マスにもスナップ');
  await page.clickDot(0.5, 15.5);
  await page.hoverDot(5.5, 13);
  page.expect('ゴースト表示', await page.evaluate(STROKES), 12);
  page.expect('ゴーストの要素', await page.evaluate(`document.querySelectorAll('g[opacity] path').length`), 1);
  await page.screenshot('editor');
  await page.key('Escape');
  page.expect('Esc でキャンセル', await page.evaluate(`document.querySelectorAll('g[opacity] path').length`), 0);

  await page.click('SVGを書き出す');
  const svg = await page.evaluate(EXPORTED);
  page.expect('viewBox', svg.match(/viewBox="[^"]*"/)?.[0], 'viewBox="0 0 1120 1120"');
  page.expect('path は 12 個', svg.match(/<path /g)?.length, 12);
  page.expect('補助要素を含まない', /<(circle|line|rect|g)\b|class=/.test(svg), false);
  page.expect('M ニブの座標', svg.includes('d="M560 140L980 560"'), true);
  await page.click('背景を含める');
  page.expect('背景を含む', (await page.evaluate(EXPORTED)).includes('fill="#FAF9F5"'), true);
  await page.screenshot('export');

  const expected = await page.evaluate(EXPORTED);
  await page.send('Browser.grantPermissions', {
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await page.click('コードをコピー');
  page.expect('クリップボード', await page.evaluate('navigator.clipboard.readText()'), expected);

  const file = join(page.outDir, 'dotnib.svg');
  await rm(file, { force: true });
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: page.outDir });
  await page.click('ダウンロード');
  let downloaded = null;
  for (let i = 0; i < 40 && downloaded === null; i++) {
    await new Promise((ok) => setTimeout(ok, 50));
    downloaded = await readFile(file, 'utf8').catch(() => null);
  }
  page.expect('ダウンロード', downloaded, expected);
}
