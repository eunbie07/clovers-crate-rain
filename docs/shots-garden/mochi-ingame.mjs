// Dev only: the mochi characters in the real game view (dist/client, /api/* stubbed), a scripted
// player (src/rabbit/bot.ts), shots at the moments that matter, and a per-frame check that the
// drawn blocks match the engine board.
// Usage (repo root, after npm run build):
//   npx rolldown src/rabbit/bot.ts --format iife --name __rbot --file <tmp>/bot.iife.js
//   BOT=<tmp>/bot.iife.js node --experimental-strip-types docs/shots-garden/mochi-ingame.mjs
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8793;
const BOT = readFileSync(process.env.BOT, 'utf8');
const DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const house = generateHouseTimeline(rules, `day-${DAY}`);
const errors = [];
const results = {};
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const open = async (w, h, touch = false) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;` });
  await ctx.route('**/gardenview.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/(\w+)\.onFinish=(\w+);/, '$1.onFinish=$2;window.__duel=$1;');
    await route.fulfill({ response: res, body });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${w}x${h}] ${m.type()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${w}x${h}] pageerror ${e.message}`));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let res;
    if (url.pathname === '/api/today') res = { type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed: `day-${DAY}`, rulesVer: rules.ver, champion: null, house, playsLeft: 3, username: 'tester', dayNumber: 3, total: 12, streak: 1, bestStreak: 2, threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null };
    else if (url.pathname === '/api/log') res = { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
    else if (url.pathname === '/api/run/start') res = { type: 'runStart', runId: 'r1', opponent: house, opponentName: 'House Champion', ver: 0, playsLeft: 2 };
    else if (url.pathname === '/api/run/submit') res = { type: 'submit', result: 'defended', beatOpponent: false, yourScore: 0, throneScore: house.final.score, rank: 3, champion: { username: 'House Champion', score: house.final.score, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4, siegeNumber: 13 };
    else return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) });
  });
  await page.goto(`http://localhost:${PORT}/game.html`);
  await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  return { ctx, page };
};

/** Bot play (or 'ko': stand in column 0) plus the per-frame board check. */
const drive = (page, mode) => page.evaluate((mode) => {
  const { createBot, botAct, PERSONAS } = window.__rbot;
  const duel = window.__duel;
  const root = document.querySelector('.garden-view');
  const canvas = root.querySelector('canvas');
  const bot = createBot(PERSONAS.sharp, 'mochi-ingame');
  const chk = { frames: 0, bad: 0, run: 0, worst: 0, sample: null };
  window.__chk = chk;
  let id = 1;
  const tap = (col) => {
    const r = root.getBoundingClientRect();
    const o = { clientX: r.left + Number(root.dataset.cols.split(',')[col]), clientY: r.top + r.height * 0.55, pointerId: id++, bubbles: true, isPrimary: true, pointerType: 'mouse' };
    canvas.dispatchEvent(new PointerEvent('pointerdown', o));
    canvas.dispatchEvent(new PointerEvent('pointerup', o));
  };
  const check = () => {
    // Settled pieces (mode 0) against the board; skipped while anything is still moving.
    const pcs = duel.wall.pieces.filter((p) => p.alive);
    if (pcs.some((p) => p.mode !== 0)) return;
    const b = duel.s.board;
    const drawn = new Map();
    for (const p of pcs) drawn.set(`${Math.round(p.x + (b.cols - 1) / 2)},${Math.round(p.y - 0.5)}`, p.v);
    const miss = [];
    for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
      const v = b.cells[r * b.cols + c];
      const d = drawn.get(`${c},${r}`);
      if ((v === -1 ? undefined : v) !== d) miss.push([c, r, v, d]);
    }
    chk.frames++;
    if (miss.length) {
      chk.run++;
      if (chk.run > chk.worst) { chk.worst = chk.run; chk.sample = miss.slice(0, 4); }
      chk.bad++;
    } else chk.run = 0;
  };
  return new Promise((resolve) => {
    const loop = () => {
      const run = duel.run;
      if (duel.mode === 'playing' && run && !duel.paused) {
        let goal = run.rabbit.goal;
        if (mode === 'ko') goal = 0;
        else {
          const shadow = { ...run, rabbit: { ...run.rabbit } };
          botAct(bot, shadow);
          goal = shadow.rabbit.goal;
        }
        if (goal !== run.rabbit.goal) tap(goal);
        check();
      }
      if (duel.mode === 'ended') return resolve(chk);
      requestAnimationFrame(loop);
    };
    loop();
  });
}, mode);

const at = (page, fn, name, timeout = 30000) => page.waitForFunction(fn, null, { timeout, polling: 'raf' }).then(async () => {
  await page.screenshot({ path: `${OUT}mochi-game-${name}.png` });
  return true;
}).catch(() => false);

try {
  {
    const { ctx, page } = await open(390, 844);
    await page.screenshot({ path: `${OUT}mochi-game-start-390x844.png` });
    await page.click('#start-btn');
    const play = drive(page, 'bot');
    const got = {};
    got.lock = await at(page, () => { const r = window.__duel.run; return r && r.crest.falling && Math.round(r.rabbit.x) === r.crest.col && r.crest.landT - r.t > 250; }, 'lock-390x844');
    got.windup = await at(page, () => window.__duel.siege.sling.visible && window.__duel.siege.foxFace?.brows.visible, 'windup-390x844');
    got.pop = await at(page, () => window.__duel.rabbit.mouths?.open.visible, 'pop-390x844');
    got.midrun = await at(page, () => (window.__duel.run?.t ?? 0) > 20000, 'midrun-390x844');
    got.bonk = await at(page, () => window.__duel.rabbit.stars.visible, 'bonk-390x844', 25000);
    results.phone = { got, check: await play };
    await ctx.close();
  }
  {
    const { ctx, page } = await open(1280, 720);
    await page.click('#start-btn');
    const play = drive(page, 'bot');
    results.wide = { midrun: await at(page, () => (window.__duel.run?.t ?? 0) > 15000, 'midrun-1280x720') };
    results.wide.check = await play;
    await ctx.close();
  }
  {
    const { ctx, page } = await open(390, 844);
    await page.click('#start-btn');
    await drive(page, 'ko');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}mochi-game-ko-390x844.png` });
    await ctx.close();
  }
  {
    // Touch pass: start with a tap, then tap columns 0 and 5 and read where Clover heads.
    const { ctx, page } = await open(390, 844, true);
    await page.tap('#start-btn');
    await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
    const goals = [];
    for (const col of [0, 5]) {
      const pt = await page.evaluate((c) => { const r = document.querySelector('.garden-view').getBoundingClientRect(); return { x: r.left + Number(document.querySelector('.garden-view').dataset.cols.split(',')[c]), y: r.top + r.height * 0.55 }; }, col);
      await page.touchscreen.tap(pt.x, pt.y);
      await page.waitForTimeout(250);
      goals.push(await page.evaluate(() => window.__duel.run.rabbit.goal));
    }
    results.touch = { goals };
    await ctx.close();
  }
} catch (err) {
  console.error('failed:', err);
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 1));
console.log('console errors/warnings:', errors.length, errors.slice(0, 10));
