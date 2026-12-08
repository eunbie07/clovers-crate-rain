// First-run hint check: shows on run 1 only, taps pass through it, gone within 3 s, absent on run 2,
// the first acorns in on run 1 bring one short line (gone within 2.5 s), and a page whose
// localStorage throws still starts a run. Offline (api 503).
// Usage (repo root, after npm run build): node docs/shots-garden/hint.mjs docs/shots-garden  (writes hint-*.png)
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
const OUT = process.argv[2];
const PORT = 8799;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });
const errors = [];
const res = {};
try {
  for (const [w, h] of [[390, 844], [315, 640], [1280, 720]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${w}] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[${w}] ${e.message}`));
    await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
    await page.goto(`http://localhost:${PORT}/game.html`);
    await page.waitForFunction(() => !document.getElementById('start-btn').disabled, null, { timeout: 20000 });
    await page.click('#start-btn');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/hint-${w}x${h}.png` });
    const before = await page.evaluate(() => document.querySelector('.garden-view').dataset.col);
    // Tap the first column through the hint.
    const pt = await page.evaluate(() => { const root = document.querySelector('.garden-view'); const r = root.getBoundingClientRect(); const hint = document.querySelector('.first-hint'); const hy = hint ? hint.getBoundingClientRect().top : r.top + r.height * 0.55; return { x: r.left + Number(root.dataset.cols.split(',')[0]), y: hy + 4 }; });
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id ?? document.elementFromPoint(x, y)?.className, pt);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => document.querySelector('.garden-view').dataset.col);
    await page.waitForTimeout(2200);
    const gone = await page.evaluate(() => document.querySelector('.first-hint') === null);
    res[`${w}`] = { hintSeen: true, elementAtTap: hit, colBefore: before, colAfter: after, goneAfter3s: gone, stored: await page.evaluate(() => localStorage.getItem('crate-rain-hinted')) };
    // Same (first) run: the first acorns in bring one short line, gone within 2.5 s, never over a tap.
    // Hop around (so the planter does not fill) until acorns land.
    let cue = false;
    for (let i = 0, end = Date.now() + 45000; !cue && Date.now() < end; i++) {
      const p = await page.evaluate((k) => { const root = document.querySelector('.garden-view'); const r = root.getBoundingClientRect(); const xs = root.dataset.cols.split(','); return { x: r.left + Number(xs[[0, 5, 2, 4, 1, 3][k % 6]]), y: r.top + r.height * 0.55 }; }, i);
      await page.mouse.click(p.x, p.y);
      cue = await page.waitForSelector('.acorn-cue', { timeout: 400 }).then(() => true).catch(() => false);
    }
    if (cue) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/hint-acorn-${w}x${h}.png` });
      res[`${w}`].acornCue = await page.evaluate(() => { const p = document.querySelector('.acorn-cue p'); const r = p.getBoundingClientRect(); return { text: p.textContent, inView: r.left >= 0 && r.right <= innerWidth, pointerEvents: getComputedStyle(document.querySelector('.acorn-cue')).pointerEvents }; });
      await page.waitForTimeout(2300);
      res[`${w}`].acornCueGone = await page.evaluate(() => document.querySelector('.acorn-cue') === null);
    } else res[`${w}`].acornCue = 'no acorns landed';
    // Second run in the same storage: no hint.
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('start-btn').disabled, null, { timeout: 20000 });
    await page.click('#start-btn');
    await page.waitForTimeout(500);
    res[`${w}`].secondRunHint = await page.evaluate(() => document.querySelector('.first-hint') !== null);
    await page.evaluate(() => new MutationObserver(() => { if (document.querySelector('.acorn-cue')) window.__cue = true; }).observe(document.body, { childList: true, subtree: true }));
    await page.waitForTimeout(25000);
    res[`${w}`].secondRunAcornCue = await page.evaluate(() => window.__cue === true);
    await ctx.close();
  }
  // Storage that throws: the run still starts.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[nostore] ${e.message}`));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
  await page.goto(`http://localhost:${PORT}/game.html`);
  await page.waitForFunction(() => !document.getElementById('start-btn').disabled, null, { timeout: 20000 });
  await page.click('#start-btn');
  await page.waitForTimeout(800);
  res.noStorage = { started: await page.evaluate(() => document.getElementById('start').classList.contains('hidden')), hint: await page.evaluate(() => document.querySelector('.first-hint') !== null) };
  await ctx.close();
} catch (e) { errors.push(`script ${e.stack}`); } finally { await browser.close(); server.kill(); }
console.log(JSON.stringify(res, null, 1));
console.log('errors', errors);
