// 円ツール: 描画、編集、円周への接続、対称描画
const PATHS = `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].map((p) => p.getAttribute('d'))`;
const TOOLS = `[...document.querySelectorAll('nav button')].map((b) => b.textContent).filter(Boolean)`;

export default async function circle(page) {
  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };
  const paths = () => page.evaluate(PATHS);
  page.expect('円弧の上に円がある', await page.evaluate(TOOLS),
    ['選択', '直線', '円', '円弧', '2次曲線', '3次曲線']);

  await page.key('2');
  await page.click('円');
  await draw([4, 4], [6, 4]);
  page.expect('円を描く', await paths(), ['M420 280A140 140 0 0 1 140 280A140 140 0 0 1 420 280Z']);
  await draw([4, 4], [4, 4]);
  page.expect('同じ点では確定しない', (await paths()).length, 1);
  await page.key('v');
  await page.clickDot(4, 2);
  await page.dragDot(6, 4, 7, 4);
  page.expect('半径を変更', (await paths())[0].startsWith('M490 280A210 210'), true);
  await page.dragDot(4, 4, 5, 5);
  page.expect('中心で移動', (await paths())[0].startsWith('M560 350A210 210'), true);

  // 1/4 スナップの最小の円
  await page.click('新規');
  await page.click('1/4');
  await page.key('o');
  await draw([4, 4], [4.27, 4.02]);
  page.expect('1/4 マスの円', await paths(), ['M297.5 280A17.5 17.5 0 0 1 262.5 280A17.5 17.5 0 0 1 297.5 280Z']);
  await page.key('1');
  await page.click('常に太い');
  await draw([4, 6], [4.25, 6]);
  await page.click('変化する');
  await draw([6, 6], [6.25, 6]);
  await draw([6, 4], [6.5, 4]);
  await draw([8, 4], [8.75, 4]);
  await draw([10, 4], [11, 4]);
  // 太さが変化する円に線をつなぐ
  await draw([6, 11], [8, 11]);
  await page.key('l');
  for (const [from, to] of [[[8, 11], [10, 11]], [[6, 13], [6, 15]], [[4, 11], [2, 9]], [[6, 9], [8, 7]]])
    await draw(from, to);
  await page.hoverDot(0, 16);
  await page.screenshot('circle-small');
  await page.click('1マス');

  await page.click('新規');
  await page.key('1');
  await page.evaluate(`(() => {
    const slider = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('太幅')).querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, 3);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.key('o');
  await draw([4, 4], [6, 4]); // 変化する
  await page.click('常に太い');
  await draw([12, 4], [14, 4]);
  await page.key('l');
  await draw([14, 4], [16, 2]); // 描き始めの点につなぐ
  await draw([12, 6], [12, 8]);
  await draw([10, 4], [8, 6]);
  await page.click('8回万華鏡対称');
  await page.click('中心を指定');
  await page.clickDot(8, 12);
  await page.key('o');
  await draw([8, 12], [9, 12]);
  const before = (await paths()).length;
  await draw([8, 10], [8, 11]);
  page.expect('対称描画で重なる円は 1 つにまとまる', (await paths()).length - before, 4);
  await page.hoverDot(0, 16);
  await page.screenshot('circle');
}
