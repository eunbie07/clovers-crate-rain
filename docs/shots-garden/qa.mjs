// Browser QA for the garden view (dist/client served statically, /api/* stubbed by route).
// Usage (repo root, after npm run build): node --experimental-strip-types docs/shots-garden/qa.mjs [a|b|e|f ...]
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { validateTimeline } from '../../src/shared/engine/timeline.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8791;
const BASE = `http://localhost:${PORT}/game.html`;
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
/** DAY=<UTC day index> fakes a day (20796 = Dec 9, the first r3 day). */
const DAY = process.env.DAY ? Number(process.env.DAY) : Math.floor(Date.now() / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const seed = `day-${DAY}`;
const house = generateHouseTimeline(rules, seed);
const rivalRun = generateHouseTimeline(rules, 'sproutqueen-run');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const results = {};
const errors = [];

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const todayBody = (over = {}) => ({
  type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed,
  rulesVer: rules.ver, champion: null, house, playsLeft: 3, username: 'tester', dayNumber: 3, total: 12, streak: 1, bestStreak: 2,
  threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null, ...over,
});

/** A page with console error capture; `api` decides the /api/* stubs (null = offline). */
const open = async (w, h, api, init) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: false });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const tag = `${w}x${h}`;
  page.on('console', (m) => { if (m.type() === 'error' && !/forced frame error/.test(m.text()) && !(api === null && /Failed to load resource.*503/.test(m.text()))) errors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${e.message}`));
  const posts = [];
  const scripts = [];
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()); });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (!api) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    const body = route.request().postData();
    if (route.request().method() === 'POST') posts.push({ path: url.pathname, body: body ? JSON.parse(body) : null });
    const res = await api(url.pathname, body ? JSON.parse(body) : null);
    return route.fulfill({ status: res.status ?? 200, contentType: 'application/json', body: JSON.stringify(res.body ?? res) });
  });
  await page.goto(BASE);
  return { ctx, page, posts, scripts };
};

const startEnabled = (page) => page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
const cols = async (page) => page.evaluate(() => {
  const root = document.querySelector('.garden-view');
  const r = root.getBoundingClientRect();
  return { xs: root.dataset.cols.split(',').map((x) => r.left + Number(x)), y: r.top + r.height * 0.55, col: root.dataset.col };
});
/** Taps random columns every ~400 ms until `ms` passes or the result card shows. */
const hop = async (page, ms) => {
  const end = Date.now() + ms;
  let i = 0;
  while (Date.now() < end) {
    if (await page.locator('#result:not(.hidden)').count()) return;
    const { xs, y } = await cols(page);
    const c = [0, 5, 2, 4, 1, 3][i++ % 6];
    await page.mouse.click(xs[c], y);
    await page.waitForTimeout(400);
  }
};
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });

try {
  // (a) offline practice to the result card at both sizes
  if (want('a')) for (const [w, h] of [[390, 844], [1280, 720]]) {
    const { ctx, page, scripts } = await open(w, h, null);
    await startEnabled(page);
    await page.waitForTimeout(600);
    await shot(page, `a-${w}x${h}-start`);
    await page.click('#start-btn');
    await hop(page, 12000);
    await shot(page, `a-${w}x${h}-midrun`);
    await hop(page, 40000);
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    await page.waitForTimeout(700);
    await shot(page, `a-${w}x${h}-result`);
    results[`a ${w}x${h}`] = { title: await page.textContent('#result-title'), score: await page.textContent('#r-score'), phaser: scripts.filter((s) => /phaser/i.test(s)).length, scripts: scripts.map((s) => s.split('/').pop()) };
    await ctx.close();
  }

  // (b) ranked run with one submit, (c) a real user's ghost, (d) pause/resume and tab hidden
  if (want('b')) {
    let runN = 0;
    const api = (path, body) => {
      if (path === '/api/today') return todayBody();
      if (path === '/api/log') return { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
      if (path === '/api/run/start') {
        runN++;
        return runN === 1
          ? { type: 'runStart', runId: 'r1', opponent: house, opponentName: 'House Champion', ver: 0, playsLeft: 2 }
          : { type: 'runStart', runId: 'r2', opponent: rivalRun, opponentName: 'sproutqueen', ver: 1, playsLeft: 1 };
      }
      if (path === '/api/run/submit') {
        const s = body.timeline.final.score;
        return { type: 'submit', result: s > house.final.score ? 'took_throne' : 'defended', beatOpponent: s > house.final.score, yourScore: s, throneScore: Math.max(s, house.final.score), rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 2, playersToday: 4, siegeNumber: 13 };
      }
      return { status: 404, body: { status: 'error', code: 'not_found', message: 'nope' } };
    };
    const { ctx, page, posts } = await open(390, 844, api);
    await startEnabled(page);
    results.b_startBtn = await page.textContent('#start-btn');
    await page.click('#start-btn');
    await page.waitForTimeout(1500);
    results.b_rivalName = await page.textContent('.garden-view #rival-name');
    await hop(page, 47000);
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, 'b-390x844-ranked-result');
    const submits = posts.filter((p) => p.path === '/api/run/submit');
    const v = submits[0] ? validateTimeline(submits[0].body.timeline, rules) : null;
    results.b = { submits: submits.length, valid: v?.ok, error: v?.ok ? null : v?.error, score: submits[0]?.body.timeline.final.score, events: submits[0]?.body.timeline.events.length, title: await page.textContent('#result-title'), sub: await page.textContent('#result-sub'), again: await page.textContent('#again-btn') };

    // (c) second run against a real user's recorded run
    await page.click('#again-btn');
    await page.waitForTimeout(1500);
    results.c_rivalName = await page.textContent('.garden-view #rival-name');
    await hop(page, 4000);
    await shot(page, 'c-390x844-real-rival');
    // (d) tab hidden -> pause card, clock frozen; resume -> clock runs
    const t0 = await page.textContent('.garden-view #time');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(300);
    const tA = await page.textContent('.garden-view #time');
    await page.waitForTimeout(2000);
    const tB = await page.textContent('.garden-view #time');
    const pauseShown = await page.locator('#pause:not(.hidden)').count();
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await shot(page, 'd-390x844-paused');
    await page.click('#resume-btn');
    await page.waitForTimeout(2600);
    const tC = await page.textContent('.garden-view #time');
    await page.waitForTimeout(1000);
    const tD = await page.textContent('.garden-view #time');
    results.d = { t0, tA, tB, pauseShown, tC, tD, frozen: tA === tB, runsAgain: tC !== tD };
    // (e2) context lost mid ranked run -> WebGL card, run discarded
    await page.evaluate(() => document.querySelector('.garden-view canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await page.locator('.webgl-card').waitFor({ timeout: 8000 });
    await page.waitForTimeout(300);
    await shot(page, 'e-390x844-context-lost-midrun');
    results.e_midrun = { card: await page.textContent('.webgl-card'), submits: posts.filter((p) => p.path === '/api/run/submit').length, startCard: await page.locator('#start:not(.hidden)').count() };
    await ctx.close();
  }

  // (e) no WebGL at all
  if (want('e')) {
    const noGl = () => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : orig.call(this, k, ...a); };
    };
    const { ctx, page, scripts } = await open(390, 844, null, noGl);
    await page.locator('.webgl-card').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await shot(page, 'e-390x844-no-webgl');
    results.e = { card: await page.textContent('.webgl-card'), startDisabled: await page.locator('#start-btn:disabled').count(), scripts: scripts.map((s) => s.split('/').pop()), canvas: await page.locator('#game-container canvas').count() };
    await ctx.close();
  }

  // (f) taps land in the intended column, view in a container smaller than the window
  if (want('f')) for (const [w, h] of [[390, 844], [375, 600]]) {
    const { ctx, page } = await open(w, h, null);
    await page.addStyleTag({ content: '#game-container{position:absolute;left:24px;top:40px;width:calc(100% - 60px);height:calc(100% - 120px)}' });
    await startEnabled(page);
    await page.click('#start-btn');
    await page.waitForTimeout(800);
    const got = [];
    for (const c of [5, 0, 3, 1, 4, 2]) {
      const { xs, y } = await cols(page);
      await page.mouse.click(xs[c], y);
      await page.waitForTimeout(1300);
      got.push([c, Number((await cols(page)).col)]);
    }
    await shot(page, `f-${w}x${h}-inset-container`);
    results[`f ${w}x${h}`] = { got, ok: got.every(([a, b]) => a === b) };
    await ctx.close();
  }
  // Page visibility and WebGL context helpers for (g) / (h).
  const setHidden = (page, on) => page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  const lose = (page) => page.evaluate(() => {
    window.__lc = document.querySelector('.garden-view canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__lc.loseContext();
  });
  const restore = (page) => page.evaluate(() => window.__lc.restoreContext());
  const clock = (page) => page.textContent('.garden-view #time');

  // (g) pause sources: 2a hide -> pause -> context lost while hidden -> back -> Resume before the
  // restore -> restore inside 3 s -> runs after the countdown; keys work after the resume.
  // 2b loss mid-play -> hide -> back -> restore with the pause card up -> stays paused until Resume.
  if (want('g')) {
    const { ctx, page } = await open(390, 844, null);
    await startEnabled(page);
    await page.click('#start-btn');
    await hop(page, 3000);
    await setHidden(page, true);
    await page.waitForTimeout(200);
    await lose(page);
    await page.waitForTimeout(500);
    await setHidden(page, false);
    await page.click('#resume-btn');
    await page.waitForTimeout(1000);
    await restore(page);
    await page.waitForTimeout(1800);
    const a1 = await clock(page);
    await page.waitForTimeout(1200);
    const a2 = await clock(page);
    const colA = await page.evaluate(() => document.querySelector('.garden-view').dataset.col);
    for (let i = 0; i < 3; i++) {
      await page.keyboard.down(colA === '0' ? 'ArrowRight' : 'ArrowLeft');
      await page.waitForTimeout(250);
      await page.keyboard.up(colA === '0' ? 'ArrowRight' : 'ArrowLeft');
    }
    await page.waitForTimeout(400);
    const colB = await page.evaluate(() => document.querySelector('.garden-view').dataset.col);
    results.g_2a = { a1, a2, runs: a1 !== a2, card: await page.locator('.webgl-card').count(), pause: await page.locator('#pause:not(.hidden)').count(), keys: { colA, colB, moved: colA !== colB }, focus: await page.evaluate(() => document.activeElement?.id) };
    // 2b on the same run
    await lose(page);
    await page.waitForTimeout(400);
    await setHidden(page, true);
    await page.waitForTimeout(3500);
    await setHidden(page, false);
    await page.waitForTimeout(500);
    await restore(page);
    const b1 = await clock(page);
    await page.waitForTimeout(1500);
    const b2 = await clock(page);
    const pauseUp = await page.locator('#pause:not(.hidden)').count();
    await page.click('#resume-btn');
    await page.waitForTimeout(2600);
    const b3 = await clock(page);
    await page.waitForTimeout(1000);
    const b4 = await clock(page);
    results.g_2b = { b1, b2, frozenWhileCardUp: b1 === b2, pauseUp, b3, b4, runsAfterResume: b3 !== b4, card: await page.locator('.webgl-card').count() };
    await ctx.close();
  }

  // (h) the view fails while POST /api/run/start is in flight: the play is spent, the card says so,
  // and Try again gives a working start card (a full run to the result card on the new view).
  if (want('h')) {
    let runN = 0;
    let release;
    const api = async (path, body) => {
      if (path === '/api/today') return todayBody();
      if (path === '/api/log') return { type: 'log', day: '', log: [], leaderboard: [], hall: [] };
      if (path === '/api/run/start') {
        runN++;
        if (runN === 1) await new Promise((r) => (release = r));
        return { type: 'runStart', runId: `r${runN}`, opponent: house, opponentName: 'House Champion', ver: 0, playsLeft: 3 - runN };
      }
      if (path === '/api/run/submit') {
        const s = body.timeline.final.score;
        return { type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: house.final.score, rank: 2, champion: { username: 'House Champion', score: house.final.score, ver: 0 }, playsLeft: 1, streak: 1, bestStreak: 2, playersToday: 4, siegeNumber: 13 };
      }
      return { status: 404, body: { status: 'error', code: 'not_found', message: 'nope' } };
    };
    const { ctx, page, posts } = await open(390, 844, api);
    await startEnabled(page);
    await page.click('#start-btn');
    await page.waitForTimeout(300);
    await lose(page);
    await page.locator('.webgl-card').waitFor({ timeout: 8000 });
    const before = await page.textContent('.webgl-card');
    release();
    await page.waitForTimeout(600);
    await shot(page, 'e-390x844-start-race');
    const after = await page.textContent('.webgl-card');
    const startUp = await page.locator('#start:not(.hidden)').count();
    await page.click('.webgl-card button');
    await startEnabled(page);
    await page.click('#start-btn');
    await page.waitForTimeout(1500);
    const t1 = await clock(page);
    await hop(page, 47000);
    await page.locator('#result:not(.hidden)').waitFor({ timeout: 15000 });
    const submits = posts.filter((p) => p.path === '/api/run/submit');
    const v = submits[0] ? validateTimeline(submits[0].body.timeline, rules) : null;
    results.h = { before, after, startUp, t1, starts: runN, submits: submits.length, valid: v?.ok, resultTitle: await page.textContent('#result-title') };
    await ctx.close();
  }
  // (i) a frame throws on the start sheet (attract loop), and teardown hits a second throw (a GL
  // buffer delete): Try again still leaves one canvas, one live WebGL context and no extra
  // document/window listeners. Debug counters come from the init script (no app code).
  if (want('i')) {
    const counters = () => {
      const live = new Map();
      const add = EventTarget.prototype.addEventListener;
      const rem = EventTarget.prototype.removeEventListener;
      const key = (t, type, fn) => `${t === document ? 'doc' : 'win'}:${type}:${String(fn).length}:${live.size}`;
      const ids = new WeakMap();
      EventTarget.prototype.addEventListener = function (type, fn, opts) {
        if ((this === document || this === window) && fn) {
          let id = ids.get(fn);
          if (!id) ids.set(fn, (id = key(this, type, fn)));
          const k = `${this === document ? 'doc' : 'win'}|${type}|${id}`;
          if (!live.has(k)) {
            live.set(k, type);
            opts?.signal?.addEventListener('abort', () => live.delete(k));
          }
        }
        return add.call(this, type, fn, opts);
      };
      EventTarget.prototype.removeEventListener = function (type, fn, opts) {
        if ((this === document || this === window) && fn && ids.has(fn)) live.delete(`${this === document ? 'doc' : 'win'}|${type}|${ids.get(fn)}`);
        return rem.call(this, type, fn, opts);
      };
      window.__listeners = () => [...live.keys()].map((k) => k.split('|').slice(0, 2).join(':')).sort().join(' ');
      const gls = [];
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (k, ...a) {
        const c = get.call(this, k, ...a);
        if (c && /webgl/.test(k) && !gls.includes(c)) gls.push(c);
        return c;
      };
      window.__liveGl = () => gls.filter((g) => !g.isContextLost()).length;
      const draw = WebGL2RenderingContext.prototype.drawElements;
      WebGL2RenderingContext.prototype.drawElements = function (...a) {
        if (window.__throwDraw) {
          window.__throwDraw = false;
          throw new Error('forced frame error');
        }
        return draw.apply(this, a);
      };
      const del = WebGL2RenderingContext.prototype.deleteBuffer;
      WebGL2RenderingContext.prototype.deleteBuffer = function (...a) {
        if (window.__throwDelete) {
          window.__throwDelete = false;
          throw new Error('forced teardown error');
        }
        return del.apply(this, a);
      };
    };
    const { ctx, page } = await open(390, 844, null, counters);
    await startEnabled(page);
    await page.waitForTimeout(1500);
    // The music's one-shot first-gesture listeners go first, so the counts compare like for like.
    await page.evaluate(() => window.dispatchEvent(new Event('pointerdown')));
    const before = await page.evaluate(() => ({ listeners: window.__listeners(), gl: window.__liveGl(), canvases: document.querySelectorAll('canvas#scene').length }));
    const forced = [];
    page.on('console', (m) => { if (/forced (frame|teardown) error/.test(m.text())) forced.push(m.type()); });
    await page.evaluate(() => { window.__throwDraw = true; window.__throwDelete = true; });
    await page.locator('.webgl-card').waitFor({ timeout: 8000 });
    await page.click('.webgl-card button');
    await startEnabled(page);
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => ({ listeners: window.__listeners(), gl: window.__liveGl(), canvases: document.querySelectorAll('canvas#scene').length, deleteThrew: window.__throwDelete === false }));
    results.i = { before, after, forced, ok: after.canvases === 1 && after.gl === 1 && after.listeners === before.listeners };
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
