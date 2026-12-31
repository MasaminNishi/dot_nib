// Phase 3: 対称描画、選択・編集、JSON 保存/読込、自動保存
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const PATHS = `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].map((p) => p.getAttribute('d'))`;
const SELECTED = `[...document.querySelectorAll('[data-testid=selection] > path[stroke-linecap]')].map((p) => p.getAttribute('d'))`;

export default async function phase3(page) {
  const paths = () => page.evaluate(PATHS);
  const selected = () => page.evaluate(SELECTED);
  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };

  // --- 対称描画 ---
  await page.key('2');
  await page.click('4回回転対称');
  await draw([8, 7], [8, 5]);
  page.expect('4 回回転', await paths(), [
    'M560 490L560 350', 'M630 560L770 560', 'M560 630L560 770', 'M490 560L350 560',
  ]);
  await page.key('z', 2);
  page.expect('対称描画は 1 回の Undo で戻る', (await paths()).length, 0);
  await page.click('左右対称');
  await page.click('中心を指定');
  await page.clickDot(4, 4);
  await draw([5, 1], [6, 2]);
  page.expect('指定した中心で左右対称', await paths(), ['M350 70L420 140', 'M210 70L140 140']);

  // --- 選択と編集 ---
  await page.click('対称なし');
  await page.key('v');
  await page.clickDot(5.5, 1.5);
  page.expect('クリックで 1 本選択', await selected(), ['M350 70L420 140']);
  await page.dragDot(6, 2, 8, 3);
  page.expect('端点をドラッグ', (await paths())[0], 'M350 70L560 210');
  await page.key('z', 2);
  page.expect('ドラッグを Undo', (await paths())[0], 'M350 70L420 140');
  await page.dragDot(5.5, 1.5, 5.5, 3.5);
  page.expect('線をドラッグして移動', (await paths())[0], 'M350 210L420 280');
  await page.key('ArrowUp');
  await page.key('ArrowUp');
  page.expect('矢印キーで移動', (await paths())[0], 'M350 70L420 140');
  await page.doubleClickDot(5.5, 1.5);
  page.expect('ダブルクリックでグループ選択', (await selected()).length, 2);
  await page.key('Escape');
  await page.dragDot(0.5, 0.5, 6.5, 2.5);
  page.expect('範囲選択', (await selected()).length, 2);
  await page.click('90°回転');
  const rotated = (await paths()).flatMap((d) => d.match(/-?[\d.]+/g).map(Number));
  page.expect('回転後もグリッドに乗る', rotated.every((v) => v % 70 === 0), true);
  await page.key('z', 2);
  await page.key('d', 2);
  page.expect('複製', [(await paths()).length, (await selected()).length], [4, 2]);
  await page.key('1');
  page.expect('選択中の線を CM ニブに変更', (await paths()).filter((d) => d.endsWith('Z')).length, 2);
  await page.key('Delete');
  page.expect('削除', (await paths()).length, 2);

  // --- 保存と読込 ---
  const file = join(page.outDir, 'pattern.dotnib.json');
  await rm(file, { force: true });
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: page.outDir });
  await page.click('保存');
  let saved = null;
  for (let i = 0; i < 40 && !saved; i++) {
    await new Promise((ok) => setTimeout(ok, 50));
    saved = await readFile(file, 'utf8').catch(() => null);
  }
  page.expect('JSON を保存', JSON.parse(saved ?? '{}').strokes?.length, 2);
  const before = await paths();
  await page.click('新規');
  page.expect('新規で空になる', (await paths()).length, 0);
  const open = async (path) => {
    const { root } = await page.send('DOM.getDocument');
    const { nodeId } = await page.send('DOM.querySelector', {
      nodeId: root.nodeId, selector: 'input[type=file]',
    });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [path] });
    await new Promise((ok) => setTimeout(ok, 300));
  };
  await open(file);
  page.expect('JSON を読込', await paths(), before);
  await page.evaluate(`window.alert = (m) => { window.alerted = m; }`);
  const broken = join(page.outDir, 'broken.json');
  await writeFile(broken, '{"version":"1","strokes":[{}]}');
  await open(broken);
  page.expect('壊れたファイルは内容を変えずに知らせる',
    [(await page.evaluate('window.alerted')).includes('strokes[0]'), await paths()], [true, before]);
  await page.reload();
  page.expect('再読み込みしても残る', await paths(), before);

  // --- 円弧の編集 ---
  await page.click('新規');
  await page.key('2');
  await page.key('a');
  await draw([1, 1], [3, 3]);
  await page.key('v');
  const middle = [1 + Math.SQRT2, 3 - Math.SQRT2]; // 弧の中央
  await page.clickDot(...middle);
  await page.clickDot(...middle);
  page.expect('通過点はクリックだけでは動かない', await paths(), ['M70 70A140 140 0 0 1 210 210']);
  await page.dragDot(...middle, 1, 3);
  page.expect('通過点をドラッグ', await paths(), ['M70 70A98.99 98.99 0 0 0 210 210']);
  await page.key('Escape');
  await page.key('1');

  // --- 目視用 ---
  await page.click('新規');
  await page.click('8回万華鏡対称');
  await page.key('q');
  await draw([8, 8], [8, 2], [11, 4]);
  await page.key('a');
  await page.click('四分円');
  await draw([10, 3], [13, 6]);
  await page.key('l');
  await draw([8, 1], [11, 2]);
  await page.screenshot('kaleidoscope-follow');
  await page.click('新規');
  await page.click('ニブ角も一緒に変える');
  await page.key('q');
  await draw([8, 8], [8, 2], [11, 4]);
  await page.key('a');
  await draw([10, 3], [13, 6]);
  await page.key('l');
  await draw([8, 1], [11, 2]);
  await page.key('v');
  await page.clickDot(9.5, 5);
  await page.screenshot('kaleidoscope-fixed');
}
