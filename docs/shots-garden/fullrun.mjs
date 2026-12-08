// Full 45 s ranked runs with a scripted player (src/rabbit/bot.ts picks the hops, sent as pointer
// events on the canvas, the view's own input path), /api/* stubbed. Also: an early planter
// overflow against a ghost that scores more later, and Bramble's tag shots.
// Usage (repo root, after npm run build):
//   npx rolldown src/rabbit/bot.ts --format iife --name __rbot --file <tmp>/bot.iife.js
//   BOT=<tmp>/bot.iife.js node --experimental-strip-types docs/shots-garden/fullrun.mjs [r3|r2|ko|tag ...]
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { validateTimeline } from '../../src/shared/engine/timeline.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8792;
const BASE = `http://localhost:${PORT}/game.html`;
const BOT = readFileSync(process.env.BOT, 'utf8');
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
const R2_DAY = Math.floor(Date.UTC(2026, 11, 8) / 86_400_000);
const R3_DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);
const results = {};
const errors = [];

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const dayData = (day) => {
  const { id: twist, rules } = twistForDay(day);
  const seed = `day-${day}`;
  return { day, twist, rules, seed, house: generateHouseTimeline(rules, seed) };
};

const open = async (w, h, d) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: false });
  // The bot module, and the Duel exposed for reading (the served bundle is patched, not the source).
  await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;` });
  await ctx.route('**/gardenview.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/(\w+)\.onFinish=(\w+);/, '$1.onFinish=$2;window.__duel=$1;');
    await route.fulfill({ response: res, body });
  });
  const page = await ctx.newPage();
  const tag = `${w}x${h}`;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  const posts = [];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postData() ? JSON.parse(route.request().postData()) : null;
    if (route.request().method() === 'POST') posts.push({ path: url.pathname, body });
    let res;
    if (url.pathname === '/api/today') {
      res = { type: 'today', houseScore: d.house.final.score, day: new Date(d.day * 86_400_000).toISOString().slice(0, 10), dayIndex: d.day, twist: d.twist, seed: d.seed, rulesVer: d.rules.ver, champion: null, house: d.house, playsLeft: 3, username: 'tester', dayNumber: d.day - R2_DAY + 2, total: 12, streak: 1, bestStreak: 2, threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null };
    } else if (url.pathname === '/api/log') res = { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
    else if (url.pathname === '/api/run/start') res = { type: 'runStart', runId: `r${posts.length}`, opponent: d.house, opponentName: 'House Champion', ver: 0, playsLeft: 2 };
    else if (url.pathname === '/api/run/submit') {
      const s = body.timeline.final.score;
      const win = s > d.house.final.score;
      res = { type: 'submit', result: win ? 'took_throne' : 'defended', beatOpponent: win, yourScore: s, throneScore: Math.max(s, d.house.final.score), rank: 1, champion: { username: win ? 'tester' : 'House Champion', score: Math.max(s, d.house.final.score), ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4, siegeNumber: 13 };
    } else return route.fulfill({ status: 404, contentType: 'application/json', body: '{"status":"error","code":"not_found","message":"nope"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) });
  });
  await page.goto(BASE);
  await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  return { ctx, page, posts };
};

/**
 * In the page: every frame the bot decides on a shadow of the run (its own `input` only writes the
 * shadow's rabbit), and a changed goal is sent as a pointer tap on that column of the canvas.
 * Also records what the HUD showed (Sundown banner, fox tag texts).
 */
const drive = (page, mode) => page.evaluate((mode) => {
  const { createBot, botAct, PERSONAS } = window.__rbot;
  const duel = window.__duel;
  const root = document.querySelector('.garden-view');
  const canvas = root.querySelector('canvas');
  const bot = createBot(PERSONAS.sharp, 'qa-fullrun');
  const seen = { laststand: false, laststandT: null, sundownCallout: false, taps: 0, tags: new Set() };
  window.__seen = seen;
  let id = 1;
  const tap = (col) => {
    const r = root.getBoundingClientRect();
    const x = r.left + Number(root.dataset.cols.split(',')[col]);
    const y = r.top + r.height * 0.55;
    const o = { clientX: x, clientY: y, pointerId: id, bubbles: true, isPrimary: true, pointerType: 'mouse' };
    canvas.dispatchEvent(new PointerEvent('pointerdown', o));
    canvas.dispatchEvent(new PointerEvent('pointerup', o));
    id++;
    seen.taps++;
  };
  return new Promise((resolve) => {
    const loop = () => {
      const run = duel.run;
      if (duel.mode === 'playing' && run && !duel.paused) {
        let goal = run.rabbit.goal;
        if (mode === 'ko') goal = 0; // stand on column 0: every crate lands there
        else {
          const shadow = { ...run, rabbit: { ...run.rabbit } };
          botAct(bot, shadow);
          goal = shadow.rabbit.goal;
        }
        if (goal !== run.rabbit.goal) tap(goal);
      }
      const ls = root.querySelector('#laststand');
      if (ls && !ls.hidden && !seen.laststand) {
        seen.laststand = true;
        seen.laststandT = run?.t ?? null;
      }
      if (/Sundown x/.test(root.querySelector('#callouts')?.textContent ?? '')) seen.sundownCallout = true;
      const ft = root.querySelector('#fox-tag');
      if (ft && !ft.hidden) seen.tags.add(ft.textContent);
      if (duel.mode === 'ended') return resolve({ ...seen, tags: [...seen.tags].slice(0, 12) });
      requestAnimationFrame(loop);
    };
    loop();
  });
}, mode);

const hudNow = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(`.garden-view ${s}`)?.textContent ?? null;
  return { you: q('#you-score'), rival: q('#rival-score'), rivalLabel: q('#rival-name'), time: q('#time') };
});

try {
  for (const [key, day] of [['r3', R3_DAY], ['r2', R2_DAY]]) {
    if (!want(key)) continue;
    const d = dayData(day);
    const { ctx, page, posts } = await open(390, 844, d);
    await page.click('#start-btn');
    const seen = await drive(page, 'bot');
    const hudEnd = await hudNow(page);
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(800);
    const hudCard = await hudNow(page);
    await page.screenshot({ path: `${OUT}full-${key}-390x844-result.png` });
    const submits = posts.filter((p) => p.path === '/api/run/submit');
    const tl = submits[0]?.body.timeline;
    const v = tl ? validateTimeline(tl, d.rules) : null;
    results[key] = {
      day: new Date(day * 86_400_000).toISOString().slice(0, 10), rulesVer: d.rules.ver, lastStandMs: d.rules.lastStandMs ?? null,
      submits: submits.length, valid: v?.ok ?? null, error: v?.ok ? null : v?.error, score: tl?.final.score, endT: tl?.final.endT, endReason: tl?.final.endReason ?? null, events: tl?.events.length,
      ghostFinal: d.house.final.score, taps: seen.taps, laststandShown: seen.laststand, laststandT: seen.laststandT, sundownCallout: seen.sundownCallout, foxTags: seen.tags,
      hudAtEnd: hudEnd, hudUnderCard: hudCard,
      card: { title: await page.textContent('#result-title'), you: await page.textContent('#r-score'), rival: await page.textContent('#r-ghost') },
    };
    await ctx.close();
  }

  if (want('ko')) {
    // Early overflow against the house ghost: his final is above his score when the planter fills.
    const d = dayData(R3_DAY);
    const { ctx, page, posts } = await open(390, 844, d);
    await page.click('#start-btn');
    await drive(page, 'ko');
    const atEnd = await page.evaluate(() => ({ endT: window.__duel.s.endT, hudRival: document.querySelector('.garden-view #rival-score').textContent }));
    await page.waitForTimeout(400);
    const mid = await hudNow(page);
    await page.screenshot({ path: `${OUT}ko-390x844-count-up.png` });
    await page.waitForTimeout(900);
    const settled = await hudNow(page);
    await page.screenshot({ path: `${OUT}ko-390x844-to-beat.png` });
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}ko-390x844-result.png` });
    const scoreAtEnd = (() => { let s = 0; for (const e of d.house.events) { if (e.t > atEnd.endT) break; s = e.scoreAfter; } return s; })();
    results.ko = {
      endT: atEnd.endT, ghostAtEnd: scoreAtEnd, ghostFinal: d.house.final.score, hudRivalAtEnd: atEnd.hudRival, hudMid: mid, hudSettled: settled, hudUnderCard: await hudNow(page),
      card: { title: await page.textContent('#result-title'), you: await page.textContent('#r-score'), rival: await page.textContent('#r-ghost') },
      submits: posts.filter((p) => p.path === '/api/run/submit').length,
    };
    await ctx.close();
  }

  if (want('loss')) {
    // A plain loss (no overflow): 45 s on a calm Sunny Day (classic twist, 2026-12-12) against a
    // ghost whose scores are five times the house run, so the bot survives but loses on points.
    const day = Math.floor(Date.UTC(2026, 11, 12) / 86_400_000);
    const d = dayData(day);
    const big = (tl) => ({ ...tl, events: tl.events.map((e) => ({ ...e, scoreAfter: e.scoreAfter * 5 })), final: { ...tl.final, score: tl.final.score * 5 } });
    d.house = big(d.house);
    const { ctx, page, posts } = await open(390, 844, d);
    await page.click('#start-btn');
    const seen = await drive(page, 'bot');
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}result-plainloss-390x844.png` });
    const submits = posts.filter((p) => p.path === '/api/run/submit');
    const tl = submits[0]?.body.timeline;
    const buttons = await page.evaluate(() => [...document.querySelectorAll('#result button, #result a')].filter((b) => b.offsetParent !== null).map((b) => `${b.textContent.trim()}${b.classList.contains('btn-alt') ? ' (alt)' : ''}`));
    results.loss = {
      twist: d.twist, submits: submits.length, score: tl?.final.score, endReason: tl?.final.endReason ?? null, endT: tl?.final.endT, ghostFinal: d.house.final.score, taps: seen.taps,
      card: { title: await page.textContent('#result-title'), sub: await page.textContent('#result-sub'), you: await page.textContent('#r-score'), rival: await page.textContent('#r-ghost') },
      buttons,
    };
    await ctx.close();
  }

  if (want('tag')) for (const [w, h] of [[390, 844], [1280, 720]]) {
    // Bramble's tag: a wind-up ('chain x3') and a gain ('+97'), shot while showing.
    const d = dayData(R3_DAY);
    const { ctx, page } = await open(w, h, d);
    await page.click('#start-btn');
    const play = drive(page, 'bot');
    const got = {};
    for (const [kind, re] of [['windup', /^chain x\d/], ['gain', /^\+\d/]]) {
      const ok = await page.waitForFunction((src) => {
        const el = document.querySelector('.garden-view #fox-tag');
        return el !== null && !el.hidden && new RegExp(src).test(el.textContent);
      }, re.source, { timeout: 40000 }).then(() => true).catch(() => false);
      if (!ok) { got[kind] = null; continue; }
      await page.waitForTimeout(420); // past the pop-in
      const rects = await page.evaluate(() => {
        const r = (s) => { const e = document.querySelector(`.garden-view ${s}`); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
        return { tag: r('#fox-tag'), text: document.querySelector('.garden-view #fox-tag').textContent, top: r('#top'), bottom: r('#bottom'), compact: document.querySelector('.garden-view #fox-tag').classList.contains('compact') };
      });
      const hit = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      got[kind] = { ...rects, overlapsTop: hit(rects.tag, rects.top), overlapsBottom: hit(rects.tag, rects.bottom) };
      await page.screenshot({ path: `${OUT}tag-${kind}-${w}x${h}.png` });
    }
    results[`tag ${w}x${h}`] = got;
    await play.catch(() => {});
    await ctx.close();
  }
} catch (err) {
  console.error('QA failed:', err);
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 1));
console.log('console errors:', errors.length, errors.slice(0, 20));
