// Beginner QA with numbers: (tap) where taps land on 320 and 390 wide screens, (acorn) the acorn
// target ring tracking vs locked, (day) a day change with the stub server. dist/client, /api/* stubbed.
// Usage (repo root, after npm run build):
//   npx rolldown src/rabbit/bot.ts --format iife --name __rbot --file <tmp>/bot.iife.js
//   BOT=<tmp>/bot.iife.js node --experimental-strip-types docs/shots-garden/qa-beginner.mjs [tap|acorn|day ...]
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';
import { TWIST_INFO } from '../../src/shared/twists.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8797;
const BOT = readFileSync(process.env.BOT, 'utf8');
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
const DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);
const errors = [];
const results = {};
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const dayData = (day) => {
  const { id: twist, rules } = twistForDay(day);
  return { day, twist, rules, seed: `day-${day}`, house: generateHouseTimeline(rules, `day-${day}`) };
};
/** /api/today for a day; `champ`: a real holder's name (null: Bramble, the house, holds it). */
const todayBody = (d, { champ = null, playsLeft = 3 } = {}) => ({
  type: 'today', houseScore: d.house.final.score, day: new Date(d.day * 86_400_000).toISOString().slice(0, 10), dayIndex: d.day, twist: d.twist, seed: d.seed,
  rulesVer: d.rules.ver, champion: champ ? { username: champ, score: 812, ver: 2, timeline: { ...d.house, final: { ...d.house.final, score: 812 } } } : null, championAvatar: null,
  house: champ ? null : d.house, playsLeft, username: 'tester', dayNumber: d.day - DAY + 3, total: 12, streak: 1, bestStreak: 2, threadId: null, threadUrl: null,
  subreddit: 'crate_rain_dev', subscribed: false, yesterday: null,
});

const open = async (w, h, handler) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;\nlocalStorage.setItem('crate-rain-hinted', '1');\nlocalStorage.setItem('toc-muted', '1');` });
  await ctx.route('**/gardenview.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/(\w+)\.onFinish=(\w+);/, '$1.onFinish=$2;window.__duel=$1;');
    await route.fulfill({ response: res, body });
  });
  const page = await ctx.newPage();
  const tag = `${w}x${h}`;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const b = route.request().postData();
    const res = handler(url.pathname, b ? JSON.parse(b) : null) ?? { status: 404, body: { status: 'error', code: 'not_found', message: 'nope' } };
    return route.fulfill({ status: res.status ?? 200, contentType: 'application/json', body: JSON.stringify(res.body ?? res) });
  });
  await page.goto(`http://localhost:${PORT}/game.html`);
  await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  return { ctx, page };
};
const plainApi = (d) => (path) => {
  if (path === '/api/today') return todayBody(d);
  if (path === '/api/log') return { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
  if (path === '/api/run/start') return { type: 'runStart', runId: 'r1', opponent: d.house, opponentName: 'House Champion', ver: 0, playsLeft: 2 };
  if (path === '/api/run/submit') return { type: 'submit', result: 'defended', beatOpponent: false, yourScore: 0, throneScore: d.house.final.score, rank: 3, champion: { username: 'House Champion', score: d.house.final.score, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4 };
  return null;
};

try {
  if (want('tap')) {
    // Column boundaries projected from the 3D planter face (x = c - 3 at mid height), at that height
    // on screen: tap each centre, 2 px inside each edge, both outer edges and 10 px past them. Each
    // tap goes to whatever element is on top there (as a finger would); the result is Clover's goal.
    const d = dayData(DAY);
    for (const [w, h] of [[320, 568], [390, 844]]) {
      const { ctx, page } = await open(w, h, plainApi(d));
      await page.click('#start-btn');
      await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
      results[`tap-${w}`] = await page.evaluate(() => {
        const duel = window.__duel;
        const cam = duel.siege.camera;
        const canvas = document.querySelector('.garden-view canvas');
        const r = canvas.getBoundingClientRect();
        const v = duel.tmp.clone();
        const rows = duel.s.rules.rows;
        const toScreen = (x) => {
          v.set(x, rows / 2, 0.43).project(cam);
          return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
        };
        const edges = [0, 1, 2, 3, 4, 5, 6].map((c) => toScreen(c - 3));
        const y = edges[3].y;
        const taps = [];
        for (let c = 0; c < 6; c++) {
          const a = edges[c].x;
          const b = edges[c + 1].x;
          taps.push([`col ${c + 1} centre`, (a + b) / 2, c], [`col ${c + 1} left edge +2px`, a + 2, c], [`col ${c + 1} right edge -2px`, b - 2, c]);
        }
        taps.push(['board left edge', edges[0].x, 0], ['board right edge', edges[6].x - 0.5, 5], ['10px left of board', edges[0].x - 10, 0], ['10px right of board', edges[6].x + 10, 5]);
        let id = 100;
        const out = [];
        for (const [what, x, wantCol] of taps) {
          const target = document.elementFromPoint(x, y);
          const o = { clientX: x, clientY: y, pointerId: id++, bubbles: true, isPrimary: true, pointerType: 'touch' };
          target?.dispatchEvent(new PointerEvent('pointerdown', o));
          target?.dispatchEvent(new PointerEvent('pointerup', o));
          const got = duel.run.rabbit.goal;
          out.push({ what, x: Math.round(x * 10) / 10, target: target === canvas ? 'canvas' : (target?.id || target?.className || 'none'), got, want: wantCol, ok: got === wantCol });
        }
        return { y: Math.round(y), colWidthPx: Math.round(edges[1].x - edges[0].x), misses: out.filter((t) => !t.ok), taps: out.length };
      });
      await ctx.close();
    }
  }
  if (want('acorn')) {
    // The acorn target ring on the planter: still tracking (aim not locked) vs locked (about to land).
    const d = dayData(DAY);
    const { ctx, page } = await open(390, 844, plainApi(d));
    await page.click('#start-btn');
    await page.evaluate(() => {
      const { createBot, botAct, PERSONAS } = window.__rbot;
      const duel = window.__duel;
      const root = document.querySelector('.garden-view');
      const canvas = root.querySelector('canvas');
      const bot = createBot(PERSONAS.sharp, 'acorn');
      let id = 1;
      const loop = () => {
        const run = duel.run;
        if (duel.mode === 'playing' && run && !duel.paused && !window.__hold) {
          const shadow = { ...run, rabbit: { ...run.rabbit } };
          botAct(bot, shadow);
          if (shadow.rabbit.goal !== run.rabbit.goal) {
            const r = root.getBoundingClientRect();
            const o = { clientX: r.left + Number(root.dataset.cols.split(',')[shadow.rabbit.goal]), clientY: r.top + r.height * 0.55, pointerId: id++, bubbles: true, isPrimary: true, pointerType: 'mouse' };
            canvas.dispatchEvent(new PointerEvent('pointerdown', o));
            canvas.dispatchEvent(new PointerEvent('pointerup', o));
          }
        }
        if (duel.mode !== 'ended') requestAnimationFrame(loop);
      };
      loop();
    });
    const state = () => page.evaluate(() => { const run = window.__duel.run; return run ? run.aims.map((m) => ({ col: m.col, locked: m.locked, left: Math.round(m.landT - run.t) })) : []; });
    /** A close crop around the first target ring on screen (CSS px box), and its colour state. */
    const ringShot = async (name) => {
      const box = await page.evaluate(() => {
        const duel = window.__duel;
        const ring = duel.rabbit.rings.find((x) => x.visible);
        if (!ring) return null;
        const v = duel.tmp.clone();
        ring.getWorldPosition(v);
        v.project(duel.siege.camera);
        const r = document.querySelector('.garden-view canvas').getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, shown: duel.rabbit.ringsShown() };
      });
      if (box) await page.screenshot({ path: `${OUT}${name}.png`, clip: { x: Math.max(0, box.x - 50), y: Math.max(0, box.y - 50), width: 100, height: 100 } });
      return box;
    };
    await page.waitForFunction(() => window.__duel.run?.aims.some((m) => !m.locked), null, { timeout: 40000, polling: 'raf' });
    await page.waitForTimeout(120);
    const tracking = await state();
    await page.screenshot({ path: `${OUT}acorn-tracking-390x844.png` });
    const trackingRing = await ringShot('acorn-ring-tracking');
    await page.waitForFunction(() => window.__duel.run?.aims.some((m) => m.locked && m.landT - window.__duel.run.t > 150), null, { timeout: 20000, polling: 'raf' });
    const locked = await state();
    await page.screenshot({ path: `${OUT}acorn-locked-390x844.png` });
    const lockedRing = await ringShot('acorn-ring-locked');
    results.acorn = { tracking, locked, trackingRing, lockedRing };
    await ctx.close();
  }
  if (want('day')) {
    // Day N (Bramble holds it, 3 runs) then N+1 (u/sproutqueen holds it, 1 run): the start sheet
    // must follow, through the real day switch (run/start answers 409 stale_day, then /api/today).
    const a = dayData(DAY);
    const b = dayData(DAY + 1);
    let next = false;
    const handler = (path) => {
      if (path === '/api/today') return next ? todayBody(b, { champ: 'sproutqueen', playsLeft: 1 }) : todayBody(a);
      if (path === '/api/log') return { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
      if (path === '/api/run/start') {
        next = true;
        return { status: 409, body: { status: 'error', code: 'stale_day', message: 'A new day started.' } };
      }
      return null;
    };
    const { ctx, page } = await open(390, 844, handler);
    const sheet = () => page.evaluate(() => {
      const t = (id) => document.getElementById(id)?.textContent.trim() ?? null;
      return { day: t('start-day'), twist: t('twist-chip'), holder: t('s-champ'), score: t('s-champ-score'), button: t('start-btn'), msg: t('start-msg'), hudRival: t('rival-name') };
    });
    const before = await sheet();
    await page.screenshot({ path: `${OUT}day-n-390x844.png` });
    await page.click('#start-btn');
    await page.waitForFunction(() => document.getElementById('s-champ')?.textContent.includes('sproutqueen'), null, { timeout: 15000 });
    await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
    await page.waitForTimeout(600);
    const after = await sheet();
    await page.screenshot({ path: `${OUT}day-n1-390x844.png` });
    results.day = { before, after, expected: { twistN: TWIST_INFO[a.twist].name, twistN1: TWIST_INFO[b.twist].name } };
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
