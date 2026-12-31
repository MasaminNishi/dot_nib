// Chromium を CDP で操作し、シナリオを実行する。追加の npm 依存なしで動く。
// 使い方: nix run .#verify-ui -- <scenario.mjs> <出力ディレクトリ> [URL]
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [scenarioPath, outArg, url = 'http://localhost:5173'] = process.argv.slice(2);
if (!scenarioPath || !outArg) {
  console.error('usage: verify-ui <scenario.mjs> <outDir> [url]');
  process.exit(2);
}
const outDir = resolve(outArg);
await mkdir(outDir, { recursive: true });
await fetch(url).catch(() => {
  console.error(`${url} に接続できません。先に配信サーバーを起動してください（SKILL.md 参照）。`);
  process.exit(2);
});

const profile = await mkdtemp(join(tmpdir(), 'dotnib-ui-'));
const chrome = spawn(
  process.env.CHROMIUM ?? 'chromium',
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--window-size=1280,860', '--no-first-run', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);

const problems = [];
let socket;
try {
  const browserWs = await new Promise((ok, fail) => {
    let log = '';
    chrome.on('error', fail);
    chrome.on('exit', () => fail(new Error(`Chromium が終了しました\n${log}`)));
    chrome.stderr.on('data', (chunk) => {
      log += chunk;
      const found = log.match(/DevTools listening on (ws:\S+)/);
      if (found) ok(found[1]);
    });
  });
  const targets = await (await fetch(`http://${new URL(browserWs).host}/json`)).json();
  socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = fail;
  });

  let nextId = 0;
  const waiting = new Map();
  let onLoad;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { ok, fail } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) fail(new Error(message.error.message));
      else ok(message.result);
    } else if (message.method === 'Page.loadEventFired') onLoad?.();
    else if (message.method === 'Runtime.exceptionThrown')
      problems.push(message.params.exceptionDetails.exception?.description ?? 'exception');
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
      problems.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      waiting.set(++nextId, { ok, fail });
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const mouse = (type, { x, y }, button = 'none') =>
    send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: button === 'none' ? 0 : 1 });
  const clickAt = async (p, button = 'left') => {
    await mouse('mouseMoved', p);
    await mouse('mousePressed', p, button);
    await mouse('mouseReleased', p, button);
  };
  /** グリッド座標 → 画面座標 */
  const dot = (x, y) =>
    evaluate(`(() => {
      const m = document.querySelector('[data-testid=canvas]').getScreenCTM();
      const p = new DOMPoint(${x} * 70, ${y} * 70).matrixTransform(m);
      return { x: p.x, y: p.y };
    })()`);

  const page = {
    send,
    outDir,
    evaluate,
    hoverDot: async (x, y) => mouse('mouseMoved', await dot(x, y)),
    clickDot: async (x, y, button) => clickAt(await dot(x, y), button),
    /** modifiers は key と同じ */
    dragDot: async (x0, y0, x1, y1, modifiers = 0) => {
      const [from, to] = [await dot(x0, y0), await dot(x1, y1)];
      const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      const common = { button: 'left', modifiers };
      const event = (type, p, extra) =>
        send('Input.dispatchMouseEvent', { type, ...p, ...common, ...extra });
      await mouse('mouseMoved', from);
      await event('mousePressed', from, { clickCount: 1 });
      await event('mouseMoved', middle, { buttons: 1 });
      await event('mouseMoved', to, { buttons: 1 });
      await event('mouseReleased', to, { clickCount: 1 });
    },
    doubleClickDot: async (x, y) => {
      const p = await dot(x, y);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'])
          await send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount });
    },
    /** 表示テキストまたは aria-label が一致する要素をクリックする */
    click: async (name) => {
      const p = await evaluate(`(() => {
        const name = ${JSON.stringify(name)};
        const el = [...document.querySelectorAll('button,label,[aria-label]')]
          .find((e) => e.textContent.trim() === name || e.getAttribute('aria-label') === name);
        if (!el) return null;
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      if (!p) throw new Error(`要素が見つかりません: ${name}`);
      await clickAt(p);
    },
    /** modifiers: 2 = Ctrl, 8 = Shift, 10 = Ctrl+Shift */
    key: async (key, modifiers = 0) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, modifiers });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, modifiers });
    },
    screenshot: async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const file = join(outDir, `${name}.png`);
      await writeFile(file, Buffer.from(data, 'base64'));
      console.log(`screenshot: ${file}`);
    },
    expect: (label, actual, expected) => {
      const pass = JSON.stringify(actual) === JSON.stringify(expected);
      console.log(`${pass ? 'ok  ' : 'FAIL'} ${label}`);
      if (!pass)
        problems.push(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    },
  };

  const waitForCanvas = () =>
    evaluate(`new Promise((ok) => {
      const wait = () => document.querySelector('[data-testid=canvas]') 
        ? setTimeout(ok, 100) // キー操作の登録（useEffect）を待つ
        : setTimeout(wait, 50);
      wait();
    })`);
  page.reload = async () => {
    const reloaded = new Promise((ok) => (onLoad = ok));
    await send('Page.reload');
    await reloaded;
    await waitForCanvas();
  };

  await send('Page.enable');
  await send('Runtime.enable');
  const loaded = new Promise((ok) => (onLoad = ok));
  await send('Page.navigate', { url });
  await loaded;
  await waitForCanvas();

  const scenario = await import(pathToFileURL(resolve(scenarioPath)));
  await scenario.default(page);
} catch (error) {
  problems.push(error.stack);
} finally {
  socket?.close();
  const exited = new Promise((ok) => chrome.once('exit', ok));
  if (chrome.exitCode === null && chrome.kill()) await exited;
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}

for (const problem of problems) console.error(`問題: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
