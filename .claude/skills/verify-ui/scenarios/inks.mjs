// インク色のプリセット。全色で線を引いて見比べる
export default async function inks(page) {
  const names = ['墨', '青黒', '藍', '青', '空色', '青緑', '赤紫', '赤'];
  page.expect('色の並び', await page.evaluate(
    `[...document.querySelectorAll('aside button[aria-label]')].map((b) => b.getAttribute('aria-label'))`,
  ), names);
  await page.click('常に太い');
  for (const [i, name] of names.entries()) {
    await page.click(name);
    await page.clickDot(2, 1 + i * 2);
    await page.clickDot(14, 1 + i * 2);
  }
  const colors = await page.evaluate(
    `[...document.querySelectorAll('[data-testid=canvas] g[clip-path] > path[stroke]')].map((p) => p.getAttribute('stroke'))`,
  );
  page.expect('全色が別の色', new Set(colors).size, names.length);
  await page.screenshot('inks');
}
