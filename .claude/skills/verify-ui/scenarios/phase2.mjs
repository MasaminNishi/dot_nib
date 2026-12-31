// Phase 2: 円弧（四分円・半円・3 点）、二次・三次ベジェ、Space による反転
const PATHS = `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].map((p) => p.getAttribute('d'))`;
const GHOST = `document.querySelector('g[opacity] path')?.getAttribute('d') ?? null`;

export default async function phase2(page) {
  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };
  const last = async () => (await page.evaluate(PATHS)).at(-1);

  // M ニブは曲線コマンドがそのまま出るので座標を照合できる
  await page.key('2');
  await page.key('a');
  await draw([1, 1], [3, 3]);
  page.expect('四分円', await last(), 'M70 70A140 140 0 0 1 210 210');
  await page.clickDot(4, 1);
  await page.hoverDot(6, 3);
  const before = await page.evaluate(GHOST);
  await page.key(' ');
  const after = await page.evaluate(GHOST);
  page.expect('Space で反転', [before, after], [
    'M280 70A140 140 0 0 1 420 210',
    'M280 70A140 140 0 0 0 420 210',
  ]);
  await page.clickDot(4, 1);
  page.expect('始点と同じ終点は無視', (await page.evaluate(PATHS)).length, 1);
  await page.clickDot(6, 3);
  await page.click('半円');
  await draw([7, 2], [9, 2]);
  page.expect('半円', await last(), 'M490 140A70 70 0 0 0 630 140');
  await page.click('3点');
  await draw([10, 2], [12, 2], [11, 3]);
  page.expect('3 点円弧', await last(), 'M700 140A70 70 0 0 0 840 140');
  await page.key('q');
  await draw([1, 6], [5, 6], [3, 4]);
  page.expect('二次ベジェ', await last(), 'M70 420Q210 280 350 420');
  await page.key('c');
  await draw([6, 6], [10, 6], [8, 3], [8, 9]);
  page.expect('三次ベジェ', await last(), 'M420 420C560 210 560 630 700 420');

  // 同じ種類の曲線を太めの CM ニブで描いて目視する
  await page.key('1');
  await page.evaluate(`(() => {
    const slider = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('太幅')).querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, 3);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await draw([1, 12], [5, 12], [5, 8], [1, 16]); // S 字
  await draw([6, 12], [9, 12], [12, 8], [3, 8]); // ループ
  await page.key('a');
  await page.click('半円');
  await draw([11, 11], [15, 11]);
  await draw([15, 11], [11, 11]);
  await page.click('四分円');
  await draw([12, 7], [15, 4]);
  page.expect('ストローク数', (await page.evaluate(PATHS)).length, 11);
  await page.key('q');
  await draw([2, 15], [14, 15]);
  await page.hoverDot(8, 12);
  await page.screenshot('curves');
}
