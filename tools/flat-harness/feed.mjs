// Feed card captures (src/client/splash.html through the vite dev server), /api/splash mocked.
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
const OUT = '/Users/a311/Documents/works/chain-duel-garden/docs/shots-garden/';
const errors = [];
const browser = await chromium.launch();
for (const [w, h] of [[400, 320], [320, 300]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${w}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror ${e.message}`));
  await page.route('**/api/splash', (r) => r.fulfill({ json: { type: 'splash', dayNumber: 1, champion: { username: 'House Champion', score: 850 }, total: 12, playsLeft: 3, streak: 0, latest: null } }));
  await page.goto('http://localhost:5199/src/client/splash.html');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}feed-${w}x${h}.png` });
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
