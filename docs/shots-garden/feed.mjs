// Feed card (splash.html) shots at the inline sizes, /api/splash stubbed: the House line, a short
// and a long (20 character) username, the dark scheme, and the viewer who holds it (self).
// Usage (repo root, after npm run build): [DAY=20796] node --experimental-strip-types docs/shots-garden/feed.mjs
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { dayNumber } from '../../src/shared/social.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8796;
const errors = [];
const results = {};
const splash = (username, self) => ({ type: 'splash', self, dayNumber: dayNumber(process.env.DAY ? Number(process.env.DAY) : Math.floor(Date.now() / 86_400_000)), champion: { username, score: 1130 }, total: 12, playsLeft: 3, streak: 2, latest: null });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });
try {
  for (const [w, h, name, user, dark, self] of [
    [400, 320, 'feed-400x320', 'sproutqueen', false],
    [320, 300, 'feed-320x300', 'sproutqueen', false],
    [343, 250, 'feed-343x250', 'sproutqueen', false],
    [600, 400, 'feed-600x400', 'sproutqueen', false],
    [320, 300, 'feed-320x300-long', 'Sproutqueen_of_Hills', false],
    [400, 320, 'feed-400x320-dark', 'sproutqueen', true],
    [400, 320, 'feed-self-400x320', 'sproutqueen', false, true],
    [320, 300, 'feed-self-320x300', 'sproutqueen', false, true],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' });
    // DAY=<UTC day index>: the page clock too (the card's day chip reads the browser clock).
    if (process.env.DAY) await ctx.clock.setFixedTime(new Date(Number(process.env.DAY) * 86_400_000 + 12 * 3_600_000));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] ${m.text()}`); });
    await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(splash(user, self)) }));
    await page.goto(`http://localhost:${PORT}/splash.html`);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}${name}.png` });
    results[name] = await page.evaluate(() => ({
      button: document.getElementById('start-button')?.textContent ?? null,
      headline: document.getElementById('headline-text')?.parentElement?.textContent?.trim() ?? null,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
    }));
    await ctx.close();
  }
} catch (err) {
  errors.push(`script: ${err.stack ?? err}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 1));
console.log('errors', errors);
