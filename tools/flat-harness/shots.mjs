// Flat view captures through tools/flat-harness (vite dev server on 5199). Virtual clock (page.clock).
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
const OUT = process.env.OUT ?? '/Users/a311/Documents/works/chain-duel-garden/docs/shots-flat/';
const BASE = 'http://localhost:5199/tools/flat-harness/index.html';
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
const errors = [];
const browser = await chromium.launch();

const open = async (w, h, query = '') => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: w < 800 });
  const page = await ctx.newPage();
  const tag = `${w}x${h}${query}`;
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${tag}] ${m.type()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  await page.clock.install();
  await page.goto(`${BASE}?${query}`);
  await page.clock.runFor(500);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
};
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });
/** Runs the virtual clock in 16 ms steps until pred() is true in the page (or the limit). */
const until = async (page, pred, limitMs, arg) => {
  for (let t = 0; t < limitMs; t += 16) {
    await page.clock.runFor(16);
    if (await page.evaluate(pred, arg)) return true;
  }
  return false;
};
const startAuto = async (page, persona = 'sharp') => {
  await page.evaluate((p) => { window.__fh.start(p); window.__fh.auto(true); }, persona);
};

if (want('attract')) {
  const { ctx, page } = await open(390, 844, 'attract=0.31');
  await page.clock.runFor(9000);
  await shot(page, 'attract-390x844');
  await ctx.close();
}

if (want('mid')) {
  for (const [w, h] of [[390, 844], [375, 600], [315, 640], [1280, 720]]) {
    const { ctx, page } = await open(w, h);
    await startAuto(page);
    if (w === 390) {
      await page.clock.runFor(6000);
      await shot(page, `early-${w}x${h}`);
      await page.clock.runFor(14000);
      await shot(page, `mid-${w}x${h}`);
      await page.clock.runFor(14000);
      await shot(page, `late-${w}x${h}`);
    } else {
      await page.clock.runFor(20000);
      await shot(page, `mid-${w}x${h}`);
    }
    await ctx.close();
  }
}

if (want('chain')) {
  const { ctx, page } = await open(390, 844);
  await page.evaluate(() => {
    const sim = window.__fh.sim();
    const orig = sim.onNote;
    window.__chain = -1;
    sim.onNote = (n) => { if (n.k === 'ev' && n.e.type === 'engine' && n.e.e.type === 'pop' && n.e.e.step >= 2) window.__chain = performance.now(); orig(n); };
  });
  await startAuto(page);
  const ok = await until(page, () => window.__chain > 0 && performance.now() - window.__chain >= 60, 44000);
  console.log('chain found', ok);
  await shot(page, 'chain-pop-390x844');
  await ctx.close();
}

if (want('fox')) {
  const { ctx, page } = await open(390, 844);
  await startAuto(page);
  let ok = await until(page, () => { const s = window.__fh.state(); return s.next !== null && s.t >= s.next - 900 && s.t < s.next; }, 44000);
  console.log('windup', ok);
  await shot(page, 'fox-windup-390x844');
  ok = await until(page, () => { const s = window.__fh.state(); return s.pending.some((a) => s.t >= a.deadline - 450); }, 10000);
  console.log('acorn flight', ok);
  await shot(page, 'fox-acorn-flight-390x844');
  await ctx.close();
}

if (want('bonk')) {
  const { ctx, page } = await open(390, 844);
  await startAuto(page, 'still');
  const ok = await until(page, () => window.__fh.state().stunned, 10000);
  await page.clock.runFor(150);
  console.log('bonk', ok);
  await shot(page, 'bonk-390x844');
  await ctx.close();
}

if (want('ko')) {
  const { ctx, page } = await open(390, 844);
  await startAuto(page, 'still');
  const ok = await until(page, () => window.__fh.state().over, 44000);
  await page.clock.runFor(350);
  console.log('ko', ok, await page.evaluate(() => window.__fh.state()));
  await shot(page, 'planter-full-ko-390x844');
  await page.clock.runFor(2500);
  console.log('results', await page.evaluate(() => window.__fh.results.map((r) => [r.result.score, r.result.ko, r.valid])));
  await ctx.close();
}

if (want('sundown')) {
  const { ctx, page } = await open(390, 844, 'day=r3');
  await startAuto(page);
  await page.clock.runFor(38500);
  console.log('log', await page.evaluate(() => window.__fh.log));
  await shot(page, 'sundown-390x844');
  await ctx.close();
}

await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
