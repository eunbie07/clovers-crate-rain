// Dev only: close-up captures of Clover and Bramble in each state.
// Usage (repo root): node docs/shots-garden/charlab.mjs   -> mochi-clover-states.png, mochi-bramble-states.png
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = new URL('.', import.meta.url).pathname;
const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'charlab-'));
execFileSync('node_modules/.bin/rolldown', [`${OUT}charlab.ts`, '--file', join(dir, 'lab.js'), '--format', 'esm'], { stdio: 'inherit' });
writeFileSync(join(dir, 'index.html'), '<!doctype html><body><script type="module" src="lab.js"></script></body>');
const PORT = 8797;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', dir], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 2400, height: 400 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}/index.html`);
  await page.waitForFunction(() => 'shoot' in window);
  console.log('build ms (incl. classes):', await page.evaluate(() => window.buildMs));
  page.on('console', (m) => { if (m.type() === 'warning') errors.push(m.text()); });
  for (const who of ['clover', 'bramble']) {
    await page.evaluate((w) => window.shoot(w), who);
    await page.locator('canvas').screenshot({ path: `${OUT}mochi-${who}-states.png` });
    await page.locator('canvas').screenshot({ path: `${OUT}mochi-${who}.png`, clip: { x: 0, y: 0, width: 400, height: 400 } });
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(errors.length ? errors.join('\n') : 'no errors');
