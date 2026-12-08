// Browser QA for the start sheet (attract loop behind it) and the result card states, with /api/*
// stubbed by route. Usage (repo root, after npm run build):
//   node --experimental-strip-types docs/shots-garden/sheet.mjs [start|run|win|loss|ko|lastrun|offline|shared ...]
// With BOT=<bot.iife.js> (see copy.mjs) the win run is played by the scripted player against
// u/sproutqueen's 612, so the win card is a real, believable one (submission images).
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { validateTimeline } from '../../src/shared/engine/timeline.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';
import { dayNumber } from '../../src/shared/social.ts';
import { readFileSync } from 'node:fs';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8793;
const BASE = `http://localhost:${PORT}/game.html`;
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
/** DAY=<UTC day index> fakes a day (20796 = Dec 9, the first r3 day). */
const DAY = process.env.DAY ? Number(process.env.DAY) : Math.floor(Date.now() / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const seed = `day-${DAY}`;
const house = generateHouseTimeline(rules, seed);
/** A rival nobody can beat (loss) and one with nothing on the board (win). */
const strong = { ...house, events: [], final: { ...house.final, score: 2_400 } };
const weak = { ...house, events: [], final: { ...house.final, score: 0 } };
/** u/sproutqueen's run: the House's hops, scored to end on 612 (under what the scripted player makes) (the holder on the feed card and start sheet). */
const QUEEN = 612;
const queen = (() => {
  const k = QUEEN / Math.max(1, house.final.score);
  const events = house.events.map((e) => ({ ...e, scoreAfter: Math.round(e.scoreAfter * k) }));
  if (events.length) events[events.length - 1].scoreAfter = QUEEN;
  return { ...house, events, final: { ...house.final, score: QUEEN } };
})();
const BOT = process.env.BOT ? readFileSync(process.env.BOT, 'utf8') : null;
/** One day number everywhere (the app computes it from the date; the stub says the same). */
const DAY_NO = dayNumber(DAY);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const results = {};
const errors = [];

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const todayBody = (over = {}) => ({
  type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed,
  rulesVer: rules.ver, champion: null, house, playsLeft: 3, username: 'tester', dayNumber: DAY_NO, total: 12, streak: 2, bestStreak: 4,
  threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null, ...over,
});
const logBody = {
  type: 'log', day: '', leaderboard: [{ username: 'sproutqueen', score: 612 }, { username: 'tester', score: 610 }],
  log: [{ user: 'sproutqueen', prev: 'House Champion', score: 612, t: Date.now() - 600_000 }], hall: [],
};

/** Ranked API: `start` / `submit` build the replies; every POST is recorded. */
const rankedApi = ({ opponent = house, opponentName = 'House Champion', left = 2, submit }) => (path, body) => {
  if (path === '/api/today') return todayBody({ playsLeft: left + 1 });
  if (path === '/api/log') return logBody;
  if (path === '/api/run/start') return { type: 'runStart', runId: 'r1', opponent, opponentName, ver: 0, playsLeft: left };
  if (path === '/api/run/submit') return submit(body.timeline.final.score);
  if (path === '/api/share') return { type: 'share', commentId: 't1_x' };
  return { status: 404, body: { status: 'error', code: 'not_found', message: 'nope' } };
};

const open = async (w, h, api, bot = false) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: false });
  if (bot) {
    await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;` });
    await ctx.route('**/gardenview.js', async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/(\w+)\.onFinish=(\w+);/, '$1.onFinish=$2;window.__duel=$1;');
      await route.fulfill({ response: res, body });
    });
  }
  const page = await ctx.newPage();
  const tag = `${w}x${h}`;
  page.on('console', (m) => { if (m.type() === 'error' && !(api === null && /Failed to load resource.*503/.test(m.text()))) errors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postData();
    calls.push({ path: url.pathname, t: Date.now(), body: body ? JSON.parse(body) : null });
    if (!api) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    const res = await api(url.pathname, body ? JSON.parse(body) : null);
    return route.fulfill({ status: res.status ?? 200, contentType: 'application/json', body: JSON.stringify(res.body ?? res) });
  });
  await page.goto(BASE);
  return { ctx, page, calls };
};

const startEnabled = (page) => page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
const cols = async (page) => page.evaluate(() => {
  const root = document.querySelector('.garden-view');
  const r = root.getBoundingClientRect();
  return { xs: root.dataset.cols.split(',').map((x) => r.left + Number(x)), y: r.top + r.height * 0.55, col: root.dataset.col };
});
const hopCols = [];
const hop = async (page, ms) => {
  hopCols.length = 0;
  const end = Date.now() + ms;
  let i = 0;
  while (Date.now() < end) {
    if (await page.locator('#result:not(.hidden)').count()) return;
    const { xs, y } = await cols(page);
    const pat = process.env.SWEEP ? [0, 1, 2, 3, 4, 5, 4, 3, 2, 1] : [0, 5, 2, 4, 1, 3];
    await page.mouse.click(xs[pat[i++ % pat.length]], y);
    await page.waitForTimeout(process.env.SWEEP ? 700 : 400);
    hopCols.push((await cols(page)).col);
  }
};
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });
/** Columns Clover stood on over `ms` (the attract loop moves him). */
const watchCols = async (page, ms) => {
  const seen = new Set();
  const end = Date.now() + ms;
  while (Date.now() < end) {
    seen.add((await cols(page)).col);
    await page.waitForTimeout(150);
  }
  return [...seen];
};
const runCalls = (calls) => calls.filter((c) => c.path.startsWith('/api/run/'));
const resultCard = (page) => page.evaluate(() => {
  const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
  const vis = (id) => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden') && e.offsetParent !== null; };
  const who = document.getElementById('r-ghost-name');
  const hud = document.querySelector('.garden-view #hud');
  return {
    title: t('result-title'), score: t('r-score'), rival: t('r-ghost'), who: t('r-ghost-name'), whoCut: who ? who.scrollWidth > who.clientWidth : null,
    rankShown: vis('r-rank-cell'), rank: t('r-rank'), again: vis('again-btn') ? t('again-btn') : null, againEnabled: vis('again-btn') && !document.getElementById('again-btn').disabled,
    share: vis('share-btn') ? t('share-btn') : null, shareEnabled: vis('share-btn') && !document.getElementById('share-btn').disabled,
    next: vis('result-next') ? t('result-next') : null, server: vis('result-server') ? t('result-server') : null, msg: vis('result-msg') ? t('result-msg') : null,
    hudHidden: hud ? getComputedStyle(hud).visibility === 'hidden' : null,
    cardFits: (() => { const c = document.querySelector('#result .card'); return c.scrollHeight <= c.clientHeight + 1; })(),
  };
});

/** The scripted player (BOT) taps the column it picks until the run ends. */
const botPlay = (page) => page.evaluate(() => {
  const { createBot, botAct, PERSONAS } = window.__rbot;
  const duel = window.__duel;
  const root = document.querySelector('.garden-view');
  const canvas = root.querySelector('canvas');
  const bot = createBot(PERSONAS.sharp, 'sheet');
  let id = 1;
  const loop = () => {
    const run = duel.run;
    if (duel.mode === 'playing' && run && !duel.paused) {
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

/** One full ranked run; `idle` = never hop (the planter overflows); `bot` = the scripted player hops. */
const fullRun = async (name, api, { idle = false, bot = false, w = 390, h = 844 } = {}) => {
  const { ctx, page, calls } = await open(w, h, api, bot);
  await startEnabled(page);
  await page.waitForTimeout(2500);
  const before = runCalls(calls).length;
  await page.click('#start-btn');
  await page.waitForTimeout(400);
  const clean = await page.evaluate(() => ({ you: document.getElementById('you-score')?.textContent, time: document.getElementById('time')?.textContent }));
  if (idle || bot) {
    if (bot) await botPlay(page);
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
  } else await hop(page, 50000);
  await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
  await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1300);
  await shot(page, `result-${name}-${w}x${h}`);
  const submits = calls.filter((c) => c.path === '/api/run/submit');
  const v = submits[0] ? validateTimeline(submits[0].body.timeline, rules) : null;
  results[name] = { hopCols: hopCols.slice(0, 24).join(''), runCallsBeforeStart: before, clean, starts: calls.filter((c) => c.path === '/api/run/start').length, submits: submits.length, valid: v?.ok ?? null, card: await resultCard(page) };
  return { ctx, page, calls };
};

try {
  if (want('start')) for (const [w, h] of [[390, 844], [375, 600], [315, 640], [1280, 720]]) {
    const { ctx, page, calls } = await open(w, h, rankedApi({ submit: () => ({}) }));
    await startEnabled(page);
    const moved = await watchCols(page, 6000);
    const name = w === 315 ? 'start-sheet-315' : `start-sheet-${w}x${h}`;
    await shot(page, name);
    const box = await page.locator('#start-btn').boundingBox();
    const card = await page.locator('#start-card').boundingBox();
    await page.click('.pill[aria-controls="pane-howto"]');
    await page.waitForTimeout(400);
    await shot(page, `${name}-howto`);
    const btnAfter = await page.locator('#start-btn').boundingBox();
    results[name] = { btnVisible: box.y >= 0 && box.y + box.height <= h, sheetFrac: +(card.height / h).toFixed(2), sheetW: card.width, colsSeen: moved, runCalls: runCalls(calls).length, btnVisibleWithPane: btnAfter.y + btnAfter.height <= h };
    await ctx.close();
  }

  if (want('run') || want('win')) {
    // With BOT: a real run against u/sproutqueen's 612 (she holds the carrot on the start sheet too).
    const champ = { champion: { username: 'sproutqueen', score: QUEEN, ver: 2, timeline: queen }, house: null };
    const base = rankedApi({
      opponent: BOT ? queen : weak, opponentName: BOT ? 'u/sproutqueen' : 'House Champion',
      submit: (s) => ({ type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 3 }, playsLeft: 2, streak: 2, bestStreak: 4, playersToday: 9, siegeNumber: 13 }),
    });
    const api = BOT ? (path, body) => (path === '/api/today' ? todayBody({ playsLeft: 3, ...champ }) : base(path, body)) : base;
    const { ctx, page } = await fullRun('win', api, { bot: !!BOT });
    // Share it, then the card's already-shared state.
    if (await page.locator('#share-btn:enabled').count()) {
      await page.click('#share-btn');
      await page.waitForTimeout(800);
    }
    results.shared = await resultCard(page);
    await shot(page, 'result-shared-390x844');
    // Hop again starts a second run from a clean state (and the result HUD comes back).
    await ctx.close();
  }
  if (want('loss')) {
    const { ctx } = await fullRun('loss', rankedApi({
      opponent: strong, opponentName: 'Bramble_the_Very_Long',
      submit: (s) => ({ type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: strong.final.score, rank: null, champion: { username: 'Bramble_the_Very_Long', score: strong.final.score, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 4 }),
    }));
    await ctx.close();
  }
  if (want('ko')) {
    const { ctx } = await fullRun('ko', rankedApi({
      submit: (s) => ({ type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: house.final.score, champion: { username: 'House Champion', score: house.final.score, ver: 0 }, playsLeft: 2, streak: 1, bestStreak: 1 }),
    }), { idle: true });
    await ctx.close();
  }
  if (want('lastrun')) {
    const { ctx } = await fullRun('lastrun', rankedApi({
      left: 0,
      submit: (s) => ({ type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: house.final.score, rank: 4, champion: { username: 'House Champion', score: house.final.score, ver: 0 }, playsLeft: 0, streak: 3, bestStreak: 4, playersToday: 6 }),
    }), { idle: true });
    await ctx.close();
  }
  if (want('offline')) {
    const { ctx, page, calls } = await open(390, 844, null);
    await startEnabled(page);
    await page.waitForTimeout(1500);
    await shot(page, 'start-sheet-offline-390x844');
    await page.click('#start-btn');
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
    await page.waitForTimeout(1300);
    await shot(page, 'result-offline-390x844');
    results.offline = { card: await resultCard(page), runCalls: runCalls(calls).length };
    await ctx.close();
  }
} catch (err) {
  errors.push(`script: ${err.stack ?? err}`);
} finally {
  await browser.close();
  server.kill();
}
log(JSON.stringify(results, null, 1));
log('errors', errors);
