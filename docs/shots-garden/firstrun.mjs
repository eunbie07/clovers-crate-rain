// First-run QA: the first-run cue sequence, the loss card's first line, Bramble's held acorn, and
// one whole first run at 320x568 with sound muted. dist/client, /api/* stubbed, r3 day (Dec 9).
// gallery: the six submission shots (gallery-*.png), one fresh-device run against u/sproutqueen
// holding the Golden Carrot with today's house run, 1,130 (her score shows from 3.5 s).
// Usage (repo root, after npm run build):
//   npx rolldown src/rabbit/bot.ts --format iife --name __rbot --file <tmp>/bot.iife.js
//   BOT=<tmp>/bot.iife.js node --experimental-strip-types docs/shots-garden/firstrun.mjs [fox|cues|loss|full ...]
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8796;
const BOT = readFileSync(process.env.BOT, 'utf8');
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
const DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const house = generateHouseTimeline(rules, `day-${DAY}`);
const strong = { ...house, final: { ...house.final, score: 9_999 } };
const errors = [];
const results = {};
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

/** `store`: localStorage set before the page loads (null: a fresh device, the first run). */
const open = async (w, h, { store = null, opponent = house, muted = false, submit = null, submitDelay = 0, rival = null } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;` });
  if (store || muted) {
    const entries = { ...(store ?? {}), ...(muted ? { 'toc-muted': '1' } : {}) };
    await ctx.addInitScript({ content: `for (const [k, v] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(k, v);` });
  }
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
    const body = route.request().postData() ? JSON.parse(route.request().postData()) : null;
    let res;
    if (url.pathname === '/api/today') res = { type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed: `day-${DAY}`, rulesVer: rules.ver, ...(rival ? { champion: { username: rival, score: opponent.final.score, ver: 2, timeline: opponent }, championAvatar: null, house: null } : { champion: null, house }), playsLeft: 3, username: 'tester', dayNumber: 2, total: 12, streak: 1, bestStreak: 2, threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null };
    else if (url.pathname === '/api/log') res = { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
    else if (url.pathname === '/api/run/start') res = { type: 'runStart', runId: 'r1', opponent, opponentName: rival ? `u/${rival}` : 'House Champion', ver: 0, playsLeft: 2 };
    else if (url.pathname === '/api/run/submit' && submit) {
      await new Promise((r) => setTimeout(r, submitDelay));
      res = submit(body.timeline.final.score);
    } else if (url.pathname === '/api/run/submit') {
      const s = body.timeline.final.score;
      res = { type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: opponent.final.score, rank: 3, champion: { username: 'House Champion', score: opponent.final.score, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4, siegeNumber: 13 };
    } else return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) });
  });
  await page.goto(`http://localhost:${PORT}/game.html`);
  await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  return { ctx, page };
};

/**
 * In the page: `bot` hops with the scripted player ('novice' persona: a slow first-timer), 'still'
 * never hops. Records every first-run cue (text, run time, its box and the lane's box) and whether a
 * cue ever covered the column in use or two showed at once.
 */
const drive = (page, mode, seed = 'firstrun') => page.evaluate(([mode, seed]) => {
  const { createBot, botAct, PERSONAS } = window.__rbot;
  const duel = window.__duel;
  const root = document.querySelector('.garden-view');
  const canvas = root.querySelector('canvas');
  const bot = createBot(PERSONAS[mode] ?? PERSONAS.sharp, seed);
  const log = { cues: [], overLane: [], twoAtOnce: 0, hopCallouts: 0 };
  window.__log = log;
  let id = 1;
  const tap = (col) => {
    const r = root.getBoundingClientRect();
    const o = { clientX: r.left + Number(root.dataset.cols.split(',')[col]), clientY: r.top + r.height * 0.55, pointerId: id++, bubbles: true, isPrimary: true, pointerType: 'mouse' };
    canvas.dispatchEvent(new PointerEvent('pointerdown', o));
    canvas.dispatchEvent(new PointerEvent('pointerup', o));
  };
  return new Promise((resolve) => {
    const loop = () => {
      const run = duel.run;
      if (duel.mode === 'playing' && run && !duel.paused) {
        if (mode !== 'still') {
          const shadow = { ...run, rabbit: { ...run.rabbit } };
          botAct(bot, shadow);
          if (shadow.rabbit.goal !== run.rabbit.goal) tap(shadow.rabbit.goal);
        }
        // Frames with a "Hop!" callout on screen.
        if ([...document.querySelectorAll('#callouts .callout')].some((c) => c.textContent === 'Hop!' && c.offsetParent !== null)) log.hopCallouts++;
        // Text cues only: the opening hint loses its line (keeps its column markers) when a cue shows.
        const shown = [...root.querySelectorAll('.first-hint')].filter((el) => el.querySelector('p'));
        if (shown.length > 1) log.twoAtOnce++;
        for (const el of shown) {
          const p = el.querySelector('p');
          const text = p.textContent;
          if (log.cues.at(-1)?.text !== text) log.cues.push({ text, t: Math.round(run.t) });
          if (!el.classList.contains('first-cue')) continue;
          // The lane: the falling crate's column, else Clover's, from the column centres on the face.
          const xs = root.dataset.cols.split(',').map(Number);
          const lane = run.crest.falling ? run.crest.col : Math.round(run.rabbit.x);
          const half = (xs[5] - xs[0]) / 10;
          const rr = root.getBoundingClientRect();
          const b = p.getBoundingClientRect();
          const l = rr.left + xs[lane] - half;
          const r = rr.left + xs[lane] + half;
          if (b.right > l + 1 && b.left < r - 1) log.overLane.push({ text, t: Math.round(run.t), lane, cue: [Math.round(b.left), Math.round(b.right)], laneX: [Math.round(l), Math.round(r)] });
        }
      }
      if (duel.mode === 'ended') return resolve(log);
      requestAnimationFrame(loop);
    };
    loop();
  });
}, [mode, seed]);

const text = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return e && !e.classList.contains('hidden') ? e.textContent.trim() : null; }, id);
const cardHeight = (page) => page.evaluate(() => Math.round(document.querySelector('#result .card').scrollHeight));

try {
  if (want('fox')) {
    // Bramble posed through the whole wind-up and throw (arm angle COCKED -2.5 .. SWING_END 0.5, the
    // acorn forced visible), a crop of him per angle; plus where the acorn starts its flight.
    for (const [w, h] of [[390, 844], [320, 568]]) {
      const { ctx, page } = await open(w, h, { store: { 'crate-rain-hinted': '1' } });
      await page.click('#start-btn');
      await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
      await page.waitForTimeout(400);
      const box = await page.evaluate(() => {
        const s = window.__duel.siege;
        const root = document.querySelector('.garden-view');
        const v = s.headTop(s.v.clone()).project(s.camera ?? window.__cam);
        return { x: ((v.x + 1) / 2) * root.clientWidth, y: ((1 - v.y) / 2) * root.clientHeight };
      }).catch(() => null);
      const clip = box ? { x: Math.max(0, Math.min(w - 120, box.x - 70)), y: Math.max(0, box.y - 20), width: 120, height: 150 } : { x: w - 120, y: h * 0.17, width: 120, height: 150 };
      const shots = [];
      for (const a of [-2.5, -2.0, -1.5, -0.9, -0.3, 0.15, 0.5]) {
        await page.evaluate((a) => {
          const s = window.__duel.siege;
          const set = Object.getPrototypeOf(s).setArm;
          s.setArm = () => set.call(s, a);
          Object.defineProperty(s.sling, 'visible', { configurable: true, get: () => true, set: () => {} });
        }, a);
        await page.waitForTimeout(150);
        shots.push(await page.screenshot({ clip }));
      }
      const sheet = `${process.env.TMP ?? OUT}fox-pose-${w}x${h}`;
      for (let i = 0; i < shots.length; i++) (await import('node:fs')).writeFileSync(`${sheet}-${i}.png`, shots[i]);
      results[`fox-${w}`] = { clip, frames: shots.length };
      await ctx.close();
    }
  }
  if (want('touch')) {
    // Two fingers: the first one down steers; a second touch is ignored until the first lifts.
    const { ctx, page } = await open(390, 844, { store: { 'crate-rain-hinted': '1' } });
    await page.click('#start-btn');
    await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
    results.touch = await page.evaluate(async () => {
      const duel = window.__duel;
      const root = document.querySelector('.garden-view');
      const canvas = root.querySelector('canvas');
      const r = root.getBoundingClientRect();
      const xs = root.dataset.cols.split(',').map(Number);
      const ev = (type, id, col) => canvas.dispatchEvent(new PointerEvent(type, { clientX: r.left + xs[col], clientY: r.top + r.height * 0.55, pointerId: id, bubbles: true, isPrimary: id === 1, pointerType: 'touch' }));
      const goal = () => duel.run.rabbit.goal;
      const out = [];
      ev('pointerdown', 1, 0); out.push(['finger 1 down col 1', goal(), 0]);
      ev('pointerdown', 2, 5); out.push(['finger 2 down col 6', goal(), 0]);
      ev('pointermove', 2, 4); out.push(['finger 2 moves col 5', goal(), 0]);
      ev('pointermove', 1, 2); out.push(['finger 1 moves col 3', goal(), 2]);
      ev('pointerup', 2, 4); ev('pointermove', 1, 1); out.push(['finger 2 up, finger 1 col 2', goal(), 1]);
      ev('pointerup', 1, 1); ev('pointerdown', 3, 5); out.push(['finger 1 up, finger 3 down col 6', goal(), 5]);
      ev('pointerup', 3, 5);
      return out.map(([what, got, want]) => ({ what, got, want, ok: got === want }));
    });
    await ctx.close();
  }
  if (want('win')) {
    // A won run: before the server answers the card claims the duel only; then it follows the server.
    const weak = { ...house, events: [], final: { ...house.final, score: 0 } };
    const took = (s) => ({ type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4 });
    const outrun = () => ({ type: 'submit', result: 'defended', beatOpponent: true, yourScore: 1, throneScore: 9_999, rank: 2, champion: { username: 'sproutqueen', score: 9_999, ver: 2 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4 });
    for (const [name, submit] of [['took', took], ['outrun', outrun]]) {
      const { ctx, page } = await open(390, 844, { store: { 'crate-rain-hinted': '1' }, opponent: weak, submit, submitDelay: 3000 });
      await page.click('#start-btn');
      drive(page, 'novice').catch(() => {});
      await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
      const card = () => page.evaluate(() => ({ title: document.getElementById('result-title').textContent, carrot: !document.getElementById('result-carrot').classList.contains('hidden'), margin: document.getElementById('result-margin').textContent }));
      const before = await card();
      await page.screenshot({ path: `${OUT}win-${name}-before-390x844.png` });
      await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800);
      results[`win-${name}`] = { before, after: await card() };
      await page.screenshot({ path: `${OUT}win-${name}-after-390x844.png` });
      await ctx.close();
    }
  }
  if (want('pop')) {
    // Pop bursts: a shot ~90 ms after the first chain pop (step 2+) and after a pop in Sundown, and
    // the frame rate (rAF intervals) in the first 30 s and in Sundown.
    for (const [w, h, reduce] of [[390, 844, false], [320, 568, true]]) {
      const { ctx, page } = await open(w, h, { store: { 'crate-rain-hinted': '1' } });
      if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.click('#start-btn');
      await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
      await page.evaluate(() => {
        const duel = window.__duel;
        window.__pops = [];
        const orig = duel.onPopVisual.bind(duel);
        duel.onPopVisual = (info, n) => { window.__pops.push({ t: duel.s.t, step: info.step, at: performance.now() }); orig(info, n); };
        const fr = { early: [], sun: [] };
        window.__fr = fr;
        let last = performance.now();
        const tick = () => {
          const now = performance.now();
          const t = duel.s.t;
          if (duel.mode === 'playing') (t >= 35000 ? fr.sun : t < 30000 ? fr.early : []).push(now - last);
          last = now;
          if (duel.mode !== 'ended') requestAnimationFrame(tick);
        };
        tick();
      });
      const play = drive(page, 'sharp');
      const popShot = (cond, name) => page.waitForFunction(cond, null, { timeout: 50000, polling: 'raf' }).then(() => page.waitForTimeout(90)).then(() => page.screenshot({ path: `${OUT}${name}-${w}x${h}.png` })).then(() => true).catch(() => false);
      const chain = await popShot(() => window.__pops.some((p) => p.step >= 2 && performance.now() - p.at < 40), 'pop-chain');
      const sun = await popShot(() => window.__pops.some((p) => p.t >= 35000 && performance.now() - p.at < 40), 'pop-sundown');
      await play;
      results[`pop-${w}${reduce ? '-reduced' : ''}`] = await page.evaluate(() => {
        const st = (a) => { const s = [...a].sort((x, y) => x - y); return { frames: s.length, avgMs: +(s.reduce((x, y) => x + y, 0) / Math.max(1, s.length)).toFixed(1), p95Ms: +(s[Math.floor(s.length * 0.95)] ?? 0).toFixed(1) }; };
        return { pops: window.__pops.length, sundownPops: window.__pops.filter((p) => p.t >= 35000).length, early: st(window.__fr.early), sundown: st(window.__fr.sun) };
      });
      Object.assign(results[`pop-${w}${reduce ? '-reduced' : ''}`], { chain, sun });
      await ctx.close();
    }
  }
  if (want('cues')) {
    // A fresh device: the first run's cues with a slow first-timer, and with one who never hops (bonk).
    for (const [w, h, mode] of [[390, 844, 'novice'], [320, 568, 'still']]) {
      const { ctx, page } = await open(w, h);
      await page.click('#start-btn');
      const play = drive(page, mode);
      const seen = new Set();
      const snap = async () => {
        for (let k = 0; k < 400; k++) {
          const cur = await page.evaluate(() => [...document.querySelectorAll('.garden-view .first-hint p')].map((p) => p.textContent)[0] ?? null).catch(() => null);
          if (cur && !seen.has(cur)) {
            seen.add(cur);
            await page.waitForTimeout(250);
            await page.screenshot({ path: `${OUT}cue-${seen.size}-${w}x${h}.png` });
          }
          if (await page.evaluate(() => window.__duel.mode === 'ended')) return;
          await page.waitForTimeout(60);
        }
      };
      await snap();
      results[`cues-${mode}-${w}`] = await play;
      await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
      await ctx.close();
    }
    // The next run on the same device shows none (and keeps the "Hop!" callouts).
    const { ctx, page } = await open(390, 844, { store: { 'crate-rain-hinted': '1' } });
    await page.click('#start-btn');
    results['cues-second-run'] = await drive(page, 'novice');
    await ctx.close();
  }
  if (want('loss')) {
    // Loss card lines from this device's past scores (the rival scores 9,999, so every run loses).
    const cases = [
      ['first', null],
      ['newbest', { best: 10, day: DAY - 1, dayBest: 10, last: 10 }],
      ['today', { best: 99_999, day: DAY, dayBest: 10, last: 10 }],
      ['gain', { best: 99_999, day: DAY, dayBest: 99_999, last: 10 }],
      ['none', { best: 99_999, day: DAY, dayBest: 99_999, last: 99_999 }],
    ];
    for (const [name, rec] of cases) {
      for (const [w, h] of [[390, 844], [320, 568]]) {
        const store = { 'crate-rain-hinted': '1', ...(rec ? { 'crate-rain-runs': JSON.stringify(rec) } : {}) };
        const { ctx, page } = await open(w, h, { store, opponent: strong });
        await page.click('#start-btn');
        await drive(page, 'novice');
        await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
        await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(1300);
        const margin = await page.evaluate(() => { const e = document.getElementById('result-margin'); return { lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) }; });
        results[`loss-${name}-${w}`] = { title: await text(page, 'result-title'), margin: await text(page, 'result-margin'), marginLines: margin.lines, goal: await text(page, 'result-goal'), card: await cardHeight(page), stored: await page.evaluate(() => localStorage.getItem('crate-rain-runs')) };
        await page.screenshot({ path: `${OUT}loss-${name}-${w}x${h}.png` });
        await ctx.close();
      }
    }
  }
  if (only.has('gallery')) {
    // Shots only when both scores are above 0 (the rival's first chain is at 3.5 s).
    const queen = house;
    const q = queen.final.score;
    const answer = (s) => (s > q
      ? { type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4 }
      : { type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: q, rank: 2, champion: { username: 'sproutqueen', score: q, ver: 2 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4 });
    const both = 'window.__duel.ghostScore > 0 && window.__duel.s.score > 0';
    const shotWhen = (page, cond, name) => page.waitForFunction(cond, null, { timeout: 50000, polling: 'raf' }).then(() => page.waitForTimeout(250)).then(() => page.screenshot({ path: `${OUT}${name}-390x844.png` })).then(() => true).catch(() => false);
    results.gallery = {};
    {
      // A fresh device: the start sheet, then a first-run cue.
      const { ctx, page } = await open(390, 844, { rival: 'sproutqueen', opponent: queen, submit: answer });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${OUT}gallery-1-start-390x844.png` });
      await page.click('#start-btn');
      await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
      drive(page, 'sharp').catch(() => {});
      results.gallery.cue = await shotWhen(page, `window.__duel.ghostScore > 0 && [...document.querySelectorAll('.garden-view .first-cue p')].some((p) => p.textContent.startsWith('Pop now'))`, 'gallery-2-cue');
      await ctx.close();
    }
    // A later run (no cues): a chain pop, a Sundown pop and the result card; again until a win (3 tries).
    for (let k = 0; k < 3 && !results.gallery.win; k++) {
      const { ctx, page } = await open(390, 844, { store: { 'crate-rain-hinted': '1' }, rival: 'sproutqueen', opponent: queen, submit: answer });
      await page.click('#start-btn');
      await page.waitForFunction(() => window.__duel?.mode === 'playing', null, { timeout: 15000 });
      await page.evaluate(() => {
        const duel = window.__duel;
        window.__pops = [];
        const orig = duel.onPopVisual.bind(duel);
        duel.onPopVisual = (info, n) => { window.__pops.push({ t: duel.s.t, step: info.step, at: performance.now() }); orig(info, n); };
      });
      const play = drive(page, 'sharp', 'qa-fullrun');
      await page.waitForFunction(() => window.__duel.s.t > 5000, null, { timeout: 15000, polling: 'raf' });
      // Both watched at once (one run): a 3+ chain before Sundown, and a pop in the last ~4.8 s.
      [results.gallery.chain, results.gallery.sundown] = await Promise.all([
        shotWhen(page, `${both} && window.__pops.some((p) => p.step >= ${Number(process.env.CHAIN_MIN ?? 3)} && p.t < 33000 && performance.now() - p.at < 40)`, 'gallery-3-chain'),
        shotWhen(page, `${both} && window.__pops.some((p) => p.t >= 35200 && performance.now() - p.at < 40)`, 'gallery-4-sundown'),
      ]);
      await play;
      await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
      await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${OUT}gallery-5-result-390x844.png` });
      results.gallery.card = { try: k + 1, title: await text(page, 'result-title'), margin: await text(page, 'result-margin') };
      results.gallery.win = results.gallery.card.title?.startsWith('You took') ?? false;
      await ctx.close();
    }
  }
  if (want('full')) {
    // One whole first run at 320x568, sound muted, a slow first-timer: shots along the way.
    const { ctx, page } = await open(320, 568, { muted: true });
    await page.screenshot({ path: `${OUT}full-320x568-0-start.png` });
    await page.click('#start-btn');
    const play = drive(page, 'novice');
    for (const [t, n] of [[800, '1-hint'], [12000, '2-early'], [30000, '3-mid'], [38000, '4-sundown']]) {
      await page.waitForFunction((t) => (window.__duel.run?.t ?? 0) > t || window.__duel.mode === 'ended', t, { timeout: 50000, polling: 'raf' });
      await page.screenshot({ path: `${OUT}full-320x568-${n}.png` });
    }
    results.full = await play;
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
    await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${OUT}full-320x568-5-result.png` });
    // Clipped or overlapping: any visible text box in the card wider than its box, or past the viewport.
    results.fullCard = await page.evaluate(() => {
      const bad = [];
      for (const e of document.querySelectorAll('#result .card *')) {
        if (e.offsetParent === null || !e.textContent.trim() || e.children.length > 0) continue;
        const r = e.getBoundingClientRect();
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') bad.push(`cut ${e.id || e.className}`);
        if (r.left < -1 || r.right > innerWidth + 1) bad.push(`off ${e.id || e.className}`);
      }
      return { bad, title: document.getElementById('result-title').textContent, margin: document.getElementById('result-margin').textContent };
    });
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
