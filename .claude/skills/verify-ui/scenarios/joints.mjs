// CM ニブの線のつなぎ目。いろいろな角度・太さ・本数を太めの線で並べる
const PATHS = `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].map((p) => p.getAttribute('d'))`;

export default async function joints(page) {
  const slide = (label, value) =>
    page.evaluate(`(() => {
      const slider = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('${label}')).querySelector('input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, ${value});
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };
  const polyline = async (...points) => {
    await page.key('l');
    await page.click('連続');
    await draw(...points, points.at(-1));
  };
  const lines = async (...pairs) => {
    await page.key('l');
    await page.click('1本ずつ');
    for (const pair of pairs) await draw(...pair);
  };

  await page.click('常に太い');
  await slide('太幅', 3);
  await polyline([1, 1], [4, 1], [4, 4], [1, 4], [1, 1]); // 長方形
  await polyline([7, 1], [9, 3], [7, 5], [5, 3], [7, 1]); // 菱形
  await polyline([12, 1], [15, 5], [10, 4], [12, 1]); // 三角形
  await lines([[3, 7], [3, 5]], [[3, 7], [1, 9]], [[3, 7], [5, 9]]); // Y 字
  await lines([[6, 6], [10, 6]], [[8, 6], [6, 9]], [[8, 6], [9, 9]]); // 線の途中から分かれる
  await polyline([11, 9], [15, 8], [11, 7]); // 鋭角
  await page.key('q');
  await draw([1, 12], [4, 12], [2, 10]); // 曲線どうしの角
  await draw([1, 12], [4, 12], [3, 14]);

  // 重なりを濃くするインクでも、角は濃くならない
  await page.click('紺碧');
  await page.click('重なりを濃くする');
  await polyline([7, 10], [9, 12], [7, 14], [5, 12], [7, 10]);
  await page.click('紅葉');

  // 「変化する」でニブ角が変わる線どうし
  await page.click('重なりを濃くする');
  await page.click('変化する');
  await lines([[10, 14], [12, 10]]);
  await page.click('90°');
  await lines([[12, 10], [14, 14]]);
  await page.click('0°');
  await lines([[14, 14], [10, 14]]);
  await page.hoverDot(16, 16);
  await page.screenshot('joints');

  // 描いている途中も、確定後と同じ形で見える
  await page.click('新規');
  await page.click('常に太い');
  await lines([[2, 2], [5, 5]]);
  await page.clickDot(5, 5);
  await page.hoverDot(8, 2);
  const ghost = await page.evaluate(`document.querySelector('g[opacity] path').getAttribute('d')`);
  await page.clickDot(8, 2);
  const paths = await page.evaluate(PATHS);
  page.expect('プレビューと確定後が一致', paths[1], ghost);
  await page.key('v');
  await page.dragDot(8, 2, 9, 4);
  page.expect('線を動かすと、つながる相手の角も変わる', (await page.evaluate(PATHS))[0] !== paths[0], true);
}
