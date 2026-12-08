// Full 45 s runs in the flat harness with real touch taps (hasTouch, page.touchscreen.tap at the
// column centres the view publishes). The 'sharp' bot decides where to go; only taps move Clover.
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
const BASE = 'http://localhost:5199/tools/flat-harness/index.html';
const errors = [];
const browser = await chromium.launch();
for (const day of ['r2', 'r3']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${day}] ${m.type()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${day}] pageerror ${e.message}`));
  await page.goto(`${BASE}?day=${day}`);
  await page.waitForFunction(() => window.__fh && window.__fh.ready() > 0);
  await page.evaluate(() => window.__fh.start('sharp'));
  const cols = (await page.evaluate(() => document.querySelector('.fv-root').dataset.cols)).split(',').map(Number);
  let taps = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const s = await page.evaluate(() => ({ want: window.__fh.want(), goal: window.__fh.sim().run.rabbit.goal, n: window.__fh.results.length }));
    if (s.n > 0) break;
    if (s.want !== null && s.want !== s.goal) {
      await page.touchscreen.tap(cols[s.want], 520);
      taps++;
    }
    await page.waitForTimeout(25);
  }
  const res = await page.evaluate(() => window.__fh.results.map((r) => ({ score: r.result.score, ko: r.result.ko, win: r.result.win, maxChain: r.result.maxChain, ghost: r.result.ghostScore, endT: r.result.timeline.final.endT, reason: r.result.timeline.final.reason, events: r.result.timeline.events.length, ver: r.result.timeline.ver, valid: r.valid })));
  const log = await page.evaluate(() => window.__fh.log);
  console.log(day, 'taps', taps, JSON.stringify(res), 'log', JSON.stringify(log));
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
