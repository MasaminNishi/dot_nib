// CM ニブの太さの出し方（変化する / 常に太い / 常に細い）
const LAST = `(() => {
  const p = [...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path')].at(-1);
  return [p.getAttribute('stroke-width'), p.getAttribute('stroke-linecap')];
})()`;

/** ニブ設定の並びと、選ばれているボタン */
const PANEL = `(() => {
  const section = [...document.querySelectorAll('aside section')].find((s) => s.querySelector('h2').textContent === 'ニブ');
  const sliders = [...section.querySelectorAll('label')].map((l) => l.querySelector('span').firstChild.textContent);
  const group = section.querySelector('[aria-label=角度]');
  return {
    sliders,
    buttons: [...group.querySelectorAll('button')].map((b) => b.textContent),
    selected: [...group.querySelectorAll('[aria-pressed=true]')].map((b) => b.textContent),
  };
})()`;

const NIBS = `[...document.querySelectorAll('aside button')]
  .filter((b) => b.textContent.endsWith('ニブ'))
  .map((b) => b.textContent + ':' + b.getAttribute('aria-pressed'))`;

export default async function widthMode(page) {
  const sliders = ['太幅', '細幅'];
  const modes = ['変化する', '常に太い', '常に細い'];
  const angles = ['-45°', '0°', '45°', '90°'];
  page.expect('変化する: 角度を選べる', await page.evaluate(PANEL), {
    sliders, buttons: [...modes, ...angles], selected: ['変化する', '-45°'],
  });
  page.expect('CM ニブが左で、初期値', await page.evaluate(NIBS), ['CMニブ:true', 'Mニブ:false']);
  await page.screenshot('nib-panel');
  await page.click('45°');
  page.expect('45° を選択', (await page.evaluate(PANEL)).selected, ['変化する', '45°']);
  for (const mode of ['常に太い', '常に細い']) {
    await page.click(mode);
    page.expect(`${mode}: バーは 2 本のまま`, await page.evaluate(PANEL), {
      sliders, buttons: modes, selected: [mode],
    });
  }
  await page.click('変化する');
  await page.click('45°');

  const draw = async (...points) => {
    for (const [x, y] of points) await page.clickDot(x, y);
  };
  const sample = async (dx) => {
    await page.key('l');
    await page.click('連続');
    await draw([dx, 1], [dx + 4, 1], [dx + 4, 5], [dx, 5], [dx, 1], [dx, 1]); // 四角
    await draw([dx, 7], [dx + 2, 9], [dx + 4, 7]); // V 字
    await page.key('Escape');
    await page.key('c');
    await draw([dx, 12], [dx + 4, 12], [dx + 4, 8], [dx, 16]); // S 字
  };
  await sample(1);
  await page.click('常に太い');
  await sample(6);
  page.expect('常に太い', await page.evaluate(LAST), ['11', 'square']);
  await page.click('常に細い');
  await sample(11);
  page.expect('常に細い', await page.evaluate(LAST), ['2.2', 'square']);
  await page.screenshot('width-mode');

  // 描いた後の線も切り替えられる
  await page.key('v');
  await page.clickDot(13, 12);
  await page.click('常に太い');
  page.expect('選択中の線を変更', await page.evaluate(LAST), ['11', 'square']);
}
