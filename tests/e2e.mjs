// End-to-end check with real key presses.
//
// Runs Chrome for Testing in a window on a virtual X display and types with
// xdotool, so Chrome's own shortcut handling is exercised exactly as it is for
// a person. Linux only:
//
//   CHROME_PATH=/path/to/chrome xvfb-run -a -s "-screen 0 1400x1000x24" node tests/e2e.mjs
//
// Needs xvfb and xdotool. Screenshots go to tests/out/.

import http from 'node:http';
import { execSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const root = path.dirname(fileURLToPath(import.meta.url));
const extension = path.resolve(root, '../extension');
const out = path.join(root, 'out');
await mkdir(out, { recursive: true });

// ------------------------------------------------------------- test pages

const colors = { a: '#e8f0fe', b: '#fef3e8', c: '#e8fef0', d: '#f6e8fe', e: '#fefde8', f: '#e8fbfe' };
const server = http.createServer((req, res) => {
  const name = req.url.slice(1) || 'a';
  const headers = { 'content-type': 'text/html' };
  if (name === 'd') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'";
  res.writeHead(200, headers);
  if (name === 'frame') return res.end('<!doctype html><body style="margin:0"><textarea id="t" style="width:100%;height:100%"></textarea>');
  const frame = name === 'f' ? `<iframe id="ifr" src="${otherOrigin}/frame" style="width:500px;height:200px;margin:40px"></iframe>` : '';
  res.end(`<!doctype html><title>Page ${name.toUpperCase()}</title>
    <body style="margin:0;font:48px system-ui;background:${colors[name] ?? '#fff'}">
    <h1 style="margin:40px">Page ${name.toUpperCase()}</h1>${frame}
    <p style="margin:40px;font-size:20px">${'Lorem ipsum dolor sit amet. '.repeat(30)}</p></body>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
const otherOrigin = `http://localhost:${port}`; // a different origin, like a cross-site embed

// ------------------------------------------------------------------ helpers

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'google-chrome',
  headless: false,
  pipe: true,
  enableExtensions: [extension],
  args: ['--no-sandbox', '--window-size=1280,860', '--window-position=0,0', '--no-first-run'],
  defaultViewport: null,
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const xdo = (args) => execSync(`xdotool ${args}`, { shell: '/bin/bash' });
function focusChrome() {
  xdo('search --onlyvisible --class chrome windowactivate --sync 2>/dev/null | head -1');
}
async function tap(keys) {
  focusChrome();
  xdo(`key ${keys}`);
  await sleep(500);
}

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}\n     ${err.message}`);
    if (process.env.DEBUG) console.log("     log:", JSON.stringify(await globalThis.__w?.evaluate(() => globalThis.__log?.splice(0))));
  }
}

try {
  const swTarget = await browser.waitForTarget(
    (t) => t.type() === 'service_worker' && t.url().endsWith('/sw.js'),
  );
  const extensionId = new URL(swTarget.url()).host;
  const worker = await swTarget.worker();
  if (process.env.DEBUG) await worker.evaluate(() => { globalThis.__log = []; chrome.commands.onCommand.addListener((c, t) => globalThis.__log.push([c, t?.title, Date.now() % 100000])); });
  globalThis.__w = worker;
  const state = () => worker.evaluate(() => globalThis.__switchback.state());
  const activeTitle = () =>
    worker.evaluate(async () => {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return t?.title;
    });

  // The settings page opens on install; check it, then close it.
  const settingsTarget = await browser.waitForTarget((t) => t.url().endsWith('/options.html'), { timeout: 5000 });
  const settingsPage = await settingsTarget.asPage();
  await sleep(500);
  await settingsPage.screenshot({ path: path.join(out, '0-settings-before.png') });

  const pages = {};
  pages.a = await settingsPage.browser().newPage();
  await pages.a.goto(`${base}/a`);
  await settingsPage.close();
  async function visit(...names) {
    for (const n of names) {
      if (!pages[n]) {
        pages[n] = await browser.newPage();
        await pages[n].goto(`${base}/${n}`);
      }
      await pages[n].bringToFront();
      await sleep(900);
    }
  }
  await visit('a', 'b', 'c', 'd', 'e', 'c'); // recent order: C, E, D, B, A

  await check('recent order follows visits', async () => {
    const titles = await worker.evaluate(async () => {
      const { order } = globalThis.__switchback.state();
      const ts = await Promise.all(order.map(([id]) => chrome.tabs.get(id).catch(() => null)));
      return ts.filter((t) => t && t.title.startsWith('Page')).map((t) => t.title);
    });
    assert.deepEqual(titles.slice(0, 5), ['Page C', 'Page E', 'Page D', 'Page B', 'Page A']);
  });

  await check('out of the box, a Ctrl+Q tap jumps to the last tab', async () => {
    await tap('ctrl+q');
    assert.equal(await activeTitle(), 'Page E');
    await tap('ctrl+q');
    assert.equal(await activeTitle(), 'Page C');
  });

  await check('out of the box, Ctrl+Shift+Q is set and starts from the oldest shown', async () => {
    const { prev } = await worker.evaluate(async () => {
      const c = await chrome.commands.getAll();
      return { prev: c.find((x) => x.name === 'switch-prev')?.shortcut };
    });
    assert.equal(prev, 'Ctrl+Shift+Q');
    focusChrome();
    xdo('keydown ctrl keydown shift');
    await sleep(80);
    xdo('key q');
    await sleep(300);
    assert.equal((await state()).session?.index, 4);
    xdo('keyup shift keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page A'); // C, E, D, B, A
    await visit('b', 'd', 'e', 'c'); // back to C, E, D, B, A
  });

  await check('out of the box, Ctrl+Tab is still Chrome\'s own (next tab in the strip)', async () => {
    await tap('ctrl+Tab'); // strip order: A B C D E, so C -> D
    assert.equal(await activeTitle(), 'Page D');
    await visit('c');
  });

  await check('holding Ctrl and tapping Q cycles with the strip', async () => {
    await visit('e', 'c'); // C, E, D, B, A
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key q');
    await sleep(450);
    assert.equal((await state()).session?.shown, true);
    xdo('key q');
    await sleep(120);
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page D');
    await visit('a', 'b', 'd', 'e', 'c'); // back to C, E, D, B, A
  });

  // Choose a different shortcut on the settings page, exactly as a person would:
  // pick it, copy the command shown, run it in the console of Chrome's shortcuts page.
  async function chooseShortcut(key, reverse) {
    const page = await browser.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await sleep(400);
    await page.click(`input[name="shortcutKey"][value="${key}"]`);
    await sleep(200);
    if ((await page.$eval('#reverse', (el) => el.checked)) !== reverse) await page.click('#reverse');
    await sleep(300);
    const command = await page.$eval('#snippet', (el) => el.textContent);
    const shortcuts = await browser.newPage();
    await shortcuts.goto('chrome://extensions/shortcuts');
    await sleep(400);
    await shortcuts.evaluate(`(async () => { ${command} })()`);
    await shortcuts.close();
    await page.bringToFront();
    await sleep(500);
    const status = await page.$eval('#statusText', (el) => el.textContent);
    const ok = await page.$eval('#shortcutCard', (el) => el.classList.contains('on'));
    return { page, status, ok };
  }

  await check('choosing Ctrl+Tab with Shift-backward on the settings page applies', async () => {
    const before = await browser.newPage();
    await before.goto(`chrome-extension://${extensionId}/options.html`);
    await sleep(300);
    await before.click('input[name="shortcutKey"][value="tab"]');
    await sleep(400);
    await before.screenshot({ path: path.join(out, '1-settings-choose.png'), fullPage: true });
    await before.close();
    const { page, status, ok } = await chooseShortcut('tab', true);
    await page.screenshot({ path: path.join(out, '1-settings-after.png') });
    await page.close();
    assert.equal(ok, true);
    assert.equal(status, 'Chrome is using Ctrl+Tab, Ctrl+Shift+Tab backward');
  });

  // Closing those tabs made Chrome activate neighbours; restore the order.
  await visit('a', 'b', 'd', 'e', 'c'); // C, E, D, B, A

  await check('quick Ctrl+Tab tap toggles to the previous tab without drawing', async () => {
    await tap('ctrl+Tab');
    assert.equal(await activeTitle(), 'Page E');
    assert.equal((await state()).session, null);
    await tap('ctrl+Tab');
    assert.equal(await activeTitle(), 'Page C');
  });

  await check('holding Ctrl shows the strip on the 2nd tab, Chrome does not switch', async () => {
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(450);
    const s = (await state()).session;
    assert.equal(s?.index, 1);
    assert.equal(s?.shown, true);
    assert.equal(await activeTitle(), 'Page C');
    await pages.c.screenshot({ path: path.join(out, '2-holding.png') });
  });

  await check('more Tab presses move the highlight and wrap', async () => {
    xdo('key Tab key Tab');
    await sleep(150);
    assert.equal((await state()).session.index, 3);
    xdo('key Tab key Tab');
    await sleep(150);
    assert.equal((await state()).session.index, 0);
    xdo('key Tab key Tab');
    await sleep(200);
    await pages.c.screenshot({ path: path.join(out, '3-moved.png') });
  });

  await check('releasing Ctrl switches to the highlighted tab', async () => {
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page D'); // C, E, D, B, A -> index 2
    assert.equal((await state()).session, null);
  });

  await check('Ctrl+Shift+Tab from a fresh start picks the oldest shown', async () => {
    focusChrome();
    xdo('keydown ctrl keydown shift');
    await sleep(80);
    xdo('key Tab');
    await sleep(300);
    assert.equal((await state()).session?.index, 4);
    xdo('keyup shift keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page A'); // D, C, E, B, A
  });

  await check('Esc closes the strip and stays put', async () => {
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(350);
    xdo('key Escape');
    await sleep(150);
    xdo('keyup ctrl');
    await sleep(400);
    assert.equal(await activeTitle(), 'Page A');
    assert.equal((await state()).session, null);
  });

  await check('works on a strict security policy page, in dark mode', async () => {
    await pages.d?.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await visit('d');
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(450);
    assert.equal((await state()).session?.shown, true);
    await pages.d.screenshot({ path: path.join(out, '4-strict-csp-dark.png') });
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page A');
  });

  await check('works when typing focus is inside a cross-site iframe', async () => {
    await visit('f');
    const box = await (await pages.f.$('#ifr')).boundingBox();
    await pages.f.mouse.click(box.x + 50, box.y + 50); // put the caret in the embedded textarea
    await sleep(300);
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(450);
    const s = (await state()).session;
    assert.equal(s?.shown, true, 'strip should stay open while Ctrl is held');
    xdo('key Tab');
    await sleep(100);
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page D'); // F, A, D, ... -> index 2
  });

  await check('closing a tab removes it from the list', async () => {
    const id = await worker.evaluate(async () => (await chrome.tabs.query({ title: 'Page B' }))[0].id);
    await pages.b.close();
    await sleep(300);
    assert.ok(!(await state()).order.some(([tid]) => tid === id));
  });

  await check('browser pages switch straight to the last tab', async () => {
    await visit('d');
    const page = await browser.newPage();
    await page.goto('chrome://version');
    await page.bringToFront();
    await sleep(800);
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(300);
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page D');
    await page.close();
  });

  await check('holding Ctrl and pressing Tab twice lands on the 3rd most recent tab', async () => {
    await visit('a', 'e', 'd'); // D, E, A, ...
    focusChrome();
    xdo('keydown ctrl');
    await sleep(60);
    xdo('key Tab');
    await sleep(120);
    xdo('key Tab');
    await sleep(80);
    xdo('keyup ctrl');
    await sleep(500);
    assert.equal(await activeTitle(), 'Page A');
  });

  await check('on a browser page, two quick presses also land on the 3rd tab', async () => {
    await visit('e', 'd'); // D, E, A, ...
    const page = await browser.newPage();
    await page.goto('chrome://version'); // version, D, E, A
    await page.bringToFront();
    await sleep(800);
    focusChrome();
    xdo('keydown ctrl');
    await sleep(60);
    xdo('key Tab');
    await sleep(150);
    xdo('key Tab');
    await sleep(80);
    xdo('keyup ctrl');
    await sleep(700);
    assert.equal(await activeTitle(), 'Page E');
    await page.close();
  });

  await check('settings page lists recent switches', async () => {
    const page = await browser.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await sleep(500);
    const rows = await page.$$eval('#diag tr', (trs) => trs.slice(1).map((tr) => [...tr.cells].map((c) => c.textContent)));
    await page.screenshot({ path: path.join(out, '5-recent-switches.png'), fullPage: true });
    await page.close();
    assert.ok(rows.length >= 5, `only ${rows.length} rows`);
    assert.ok(rows.some((r) => r[2] === 'true'), 'expected some held switches');
    assert.ok(rows.some((r) => r[2] === 'no reply'), 'expected a browser-page switch');
  });

  await check('switched off: Ctrl+Tab moves through the tab strip, badge says OFF', async () => {
    const popup = await browser.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await sleep(300);
    await popup.click('#enabled'); // the popup's on/off switch
    await sleep(300);
    await popup.screenshot({ path: path.join(out, '6-popup-off.png') });
    await popup.close();
    const badge = await worker.evaluate(() => chrome.action.getBadgeText({}));
    assert.equal(badge, 'OFF');
    await visit('a'); // strip order is A, C, D, E, F ... (B was closed)
    const strip = await worker.evaluate(async () => {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const all = await chrome.tabs.query({ windowId: t.windowId });
      return all.sort((x, y) => x.index - y.index).map((x) => x.title);
    });
    const expected = strip[(strip.indexOf('Page A') + 1) % strip.length];
    await tap('ctrl+Tab');
    assert.equal(await activeTitle(), expected);
    await tap('ctrl+shift+Tab');
    assert.equal(await activeTitle(), 'Page A');
  });

  await check('switched back on from the settings page: recent tabs again', async () => {
    const page = await browser.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await sleep(300);
    assert.equal(await page.$eval('#enabled', (el) => el.checked), false);
    await page.click('#enabled');
    await sleep(300);
    await page.close();
    assert.equal(await worker.evaluate(() => chrome.action.getBadgeText({})), '');
    await visit('d', 'a'); // A, D, ...
    await tap('ctrl+Tab');
    assert.equal(await activeTitle(), 'Page D');
  });

  await check('previews were captured', async () => {
    const n = await worker.evaluate(async () => {
      const { thumbs } = await chrome.storage.session.get('thumbs');
      return thumbs?.length ?? 0;
    });
    assert.ok(n >= 3, `only ${n} previews`);
    // Save every preview so a person can check none caught the strip itself.
    const shots = await worker.evaluate(async () => (await chrome.storage.session.get('thumbs')).thumbs ?? []);
    const fs = await import('node:fs/promises');
    for (const [tabId, url] of shots) {
      await fs.writeFile(path.join(out, `preview-${tabId}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
  });
  await check('switching back to Ctrl+Q gives Chrome its Ctrl+Tab back', async () => {
    const { page, status, ok } = await chooseShortcut('q', true);
    await page.close();
    assert.equal(ok, true);
    assert.equal(status, 'Chrome is using Ctrl+Q, Ctrl+Shift+Q backward');
    await visit('a');
    const strip = await worker.evaluate(async () => {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const all = await chrome.tabs.query({ windowId: t.windowId });
      return all.sort((x, y) => x.index - y.index).map((x) => x.title);
    });
    await tap('ctrl+Tab');
    assert.equal(await activeTitle(), strip[(strip.indexOf('Page A') + 1) % strip.length]);
    await visit('d', 'a');
    await tap('ctrl+q');
    assert.equal(await activeTitle(), 'Page D');
  });

  // Keep last: it reloads the extension, which replaces the worker above.
  await check('reloading the extension mid-switch leaves no stuck strip or errors', async () => {
    const ctl = await browser.newPage();
    await ctl.goto('chrome://extensions');
    await sleep(400);
    await ctl.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    await visit('c');
    focusChrome();
    xdo('keydown ctrl');
    await sleep(80);
    xdo('key Tab');
    await sleep(450);
    await ctl.evaluate((id) => chrome.developerPrivate.reload(id, { failQuietly: false }), extensionId);
    xdo('keyup ctrl');
    await sleep(1500);
    const open = await pages.c.evaluate(
      () => [...document.querySelectorAll('tab-switchback-overlay')].filter((h) => h.matches(':popover-open')).length,
    );
    await pages.c.mouse.move(600, 380);
    await pages.c.mouse.move(640, 400);
    await pages.c.mouse.down();
    await pages.c.mouse.up();
    await sleep(500);
    const errors = await ctl.evaluate(
      async (id) => (await chrome.developerPrivate.getExtensionInfo(id)).runtimeErrors.map((e) => e.message),
      extensionId,
    );
    await ctl.close();
    assert.equal(open, 0, 'a strip was left on screen');
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
