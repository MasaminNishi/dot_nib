// Phase 4: ズーム・パン、ガイド、インク、書き出しオプション、PNG
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const PATHS = `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].map((p) => p.getAttribute('d'))`;
const VIEW = `document.querySelector('[data-testid=canvas]').getAttribute('viewBox').split(' ').map(Number)`;
const CODE = `document.querySelector('textarea').value`;

export default async function phase4(page) {
  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };
  const screenOf = (x, y) =>
    page.evaluate(`(() => {
      const p = new DOMPoint(${x * 70}, ${y * 70})
        .matrixTransform(document.querySelector('[data-testid=canvas]').getScreenCTM());
      return { x: p.x, y: p.y };
    })()`);
  // ホイールイベントの座標は整数に丸められ、その誤差が拡大率の分だけ広がる
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1.5;

  // --- ズームとパン ---
  const before = await screenOf(12, 4);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...before, deltaX: 0, deltaY: -500 });
  await new Promise((ok) => setTimeout(ok, 100));
  page.expect('ホイールで拡大', (await page.evaluate(VIEW))[2] < 700, true);
  const zoomed = await screenOf(12, 4);
  console.log('ずれ(px):', Math.hypot(before.x - zoomed.x, before.y - zoomed.y));
  page.expect('カーソル下の点は動かない', near(before, zoomed), true);
  await page.key('1');
  await draw([11, 3], [13, 5]);
  page.expect('拡大中も正しくスナップ', await page.evaluate(PATHS), ['M770 210L910 350']);
  const target = await screenOf(13, 5);
  await page.hoverDot(12, 4);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ' });
  await page.dragDot(12, 4, 13, 5);
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ' });
  page.expect('Space + ドラッグで移動', near(target, await screenOf(12, 4)), true);
  page.expect('移動中は描画しない', (await page.evaluate(PATHS)).length, 1);
  await page.key('0', 2);
  page.expect('Ctrl+0 でリセット', await page.evaluate(VIEW), [-35, -35, 1190, 1190]);

  // --- インクとガイド ---
  await page.click('新規');
  await page.key('2');
  await page.click('8回万華鏡対称');
  await page.click('重なりを濃くする');
  await page.click('紺碧');
  await page.evaluate(`(() => {
    const slider = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('太幅')).querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, 3);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.key('q');
  await draw([8, 8], [8, 3], [13, 4]);
  await page.click('紅葉');
  await page.key('a');
  await page.click('半円');
  await draw([5, 5], [11, 5]);
  await page.click('丸アイコンの範囲を表示');
  await page.click('余白の目安を表示');
  await page.screenshot('ink-guides');

  // --- 書き出し ---
  await page.click('書き出す');
  page.expect('ガイドは書き出さない', (await page.evaluate(CODE)).includes('#3f9d78'), false);
  page.expect('透過インク', (await page.evaluate(CODE)).includes('mix-blend-mode:multiply'), true);
  await page.click('描いた範囲');
  await page.click('0.5マス');
  await page.click('円形');
  await page.click('背景を含める');
  const code = await page.evaluate(CODE);
  const [, , w, h] = code.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
  page.expect('描いた範囲に合わせて正方形', [w === h, w < 1120], [true, true]);
  page.expect('円形に切り抜く', code.includes('<circle'), true);
  await page.screenshot('export-options');

  const file = join(page.outDir, 'dotnib-1024.png');
  await rm(file, { force: true });
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: page.outDir });
  await page.click('1024');
  await page.click('PNGを保存');
  let png = null;
  for (let i = 0; i < 60 && !png; i++) {
    await new Promise((ok) => setTimeout(ok, 50));
    png = await readFile(file).catch(() => null);
  }
  page.expect('PNG の寸法', png && [png.readUInt32BE(16), png.readUInt32BE(20)], [1024, 1024]);
  console.log(`png: ${file}`);
}
