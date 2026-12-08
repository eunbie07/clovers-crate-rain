// Screenshots for the copy diet and the clover crate (copy-*.png, crate-*.png), /api/* stubbed.
// Usage (repo root, after npm run build):
//   npx rolldown src/rabbit/bot.ts --format iife --name __rbot --file <tmp>/bot.iife.js
//   BOT=<tmp>/bot.iife.js node --experimental-strip-types docs/shots-garden/copy.mjs [start|run]
// The run pass is played by the scripted player (src/rabbit/bot.ts), so it scores and passes the rival.
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';
import { dayNumber } from '../../src/shared/social.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8795;
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
/** DAY=<UTC day index> fakes a day (20796 = Dec 9, the first r3 day). */
const DAY = process.env.DAY ? Number(process.env.DAY) : Math.floor(Date.now() / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const seed = `day-${DAY}`;
const house = generateHouseTimeline(rules, seed);
const early = house.events.filter((e) => e.t < 6000);
/** A rival who scores early then stops: the player passes them. */
const passable = { ...house, events: early, final: { ...house.final, score: early.at(-1)?.scoreAfter ?? 0 } };
const strong = { ...house, events: [], final: { ...house.final, score: 2_400 } };
/** The holder on the start sheet: 612, as on the feed card and the sheet.mjs win. */
const held = { ...house, final: { ...house.final, score: 612 } };
const BOT = process.env.BOT ? readFileSync(process.env.BOT, 'utf8') : null;
const errors = [];
const results = {};
const AVATAR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#ff4500"/><circle cx="20" cy="18" r="9" fill="#fff"/></svg>')}`;
/** Reddit's longest name (20 characters); RIVAL=sproutqueen for the short-name submission set. */
const LONG = process.env.RIVAL ?? 'Sproutqueen_of_Hills';

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const today = (over = {}) => ({
  type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed,
  rulesVer: rules.ver, champion: null, house, playsLeft: 3, username: 'tester', dayNumber: dayNumber(DAY), total: 12, streak: 2, bestStreak: 4,
  threadId: null, threadUrl: null, subreddit: 'crate_rain_dev', subscribed: false, yesterday: null, ...over,
});
const api = ({ todayOver = {}, opponent = house, opponentName = 'House Champion', submit }) => (path, body) => {
  if (path === '/api/today') return today(todayOver);
  if (path === '/api/log') return { type: 'log', day: '', leaderboard: [], log: [], hall: [] };
  if (path === '/api/run/start') return { type: 'runStart', runId: 'r1', opponent, opponentName, ver: 0, playsLeft: 2 };
  if (path === '/api/run/submit') return submit(body.timeline.final.score);
  return { status: 404, body: { status: 'error', code: 'not_found', message: 'nope' } };
};
const open = async (w, h, handler) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  if (BOT) {
    await ctx.addInitScript({ content: `${BOT}\nwindow.__rbot = __rbot;` });
    await ctx.route('**/gardenview.js', async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/(\w+)\.onFinish=(\w+);/, '$1.onFinish=$2;window.__duel=$1;');
      await route.fulfill({ response: res, body });
    });
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${w}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${w}] ${m.text()}`); });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const b = route.request().postData();
    const res = await handler(url.pathname, b ? JSON.parse(b) : null);
    return route.fulfill({ status: res.status ?? 200, contentType: 'application/json', body: JSON.stringify(res.body ?? res) });
  });
  await page.goto(`http://localhost:${PORT}/game.html`);
  await page.locator('#start-btn:enabled').waitFor({ timeout: 20000 });
  return { ctx, page };
};
const shot = (page, name, clip) => page.screenshot({ path: `${OUT}${name}.png`, ...(clip ? { clip } : {}) });
/** Elements whose text overflows or wraps where it should not (one-line rows). */
const overflow = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null && e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className), sel);
const lines = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); if (!e || e.offsetParent === null) return 0; return Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight || '20')); }, id);
const cols = (page) => page.evaluate(() => {
  const root = document.querySelector('.garden-view');
  const r = root.getBoundingClientRect();
  return { xs: root.dataset.cols.split(',').map((x) => r.left + Number(x)), y: r.top + r.height * 0.55 };
});
const text = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return e && !e.classList.contains('hidden') ? e.textContent.trim() : null; }, id);

try {
  if (want('start')) {
    for (const [w, h] of [[390, 844], [315, 640]]) {
      for (const [kind, over] of [['house', {}], ['user', { champion: { username: LONG, score: 612, ver: 2, timeline: held }, championAvatar: null, house: null }], ['avatar', { champion: { username: 'sproutqueen', score: 612, ver: 2, timeline: held }, championAvatar: AVATAR, house: null }]]) {
        if (kind === 'avatar' && w === 315) continue;
        const { ctx, page } = await open(w, h, api({ todayOver: over, submit: () => ({}) }));
        await page.waitForTimeout(2500);
        await shot(page, `copy-start-${kind}-${w}x${h}`);
        results[`start-${kind}-${w}`] = { beat: await text(page, 'start-beat'), beatLines: await lines(page, 'start-beat'), btn: await text(page, 'start-btn'), cut: await overflow(page, '#start .status-row, #start .day-chip, #start-btn') };
        if (kind === 'house') {
          await page.click('.pill[aria-controls="pane-howto"]');
          await page.waitForTimeout(400);
          await shot(page, `copy-howto-${w}x${h}`);
          await page.click('.pill[aria-controls="pane-today"]');
          await page.waitForTimeout(400);
          await shot(page, `copy-today-${w}x${h}`);
        }
        await ctx.close();
      }
    }
  }
  if (want('run')) {
    if (!BOT) throw new Error('run needs BOT=<bot.iife.js> (see Usage)');
    const took = (s) => ({ type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 4, playersToday: 9 });
    for (const [w, h, opp, oppName, submit, res] of [
      [315, 640, passable, `u/${LONG}`, took, 'win'],
      [390, 844, passable, `u/${LONG}`, (s) => ({ type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 4, playersToday: 9 }), 'win'],
      [315, 640, strong, `u/${LONG}`, (s) => ({ type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: 2400, rank: 5, champion: { username: LONG, score: 2400, ver: 1 }, playsLeft: 1, streak: 1, bestStreak: 1, playersToday: 9 }), 'loss'],
    ]) {
      const { ctx, page } = await open(w, h, api({ opponent: opp, opponentName: oppName, submit }));
      await page.waitForTimeout(1500);
      await page.click('#start-btn');
      // In-page: the bot plays (taps the column it picks) and every callout text is recorded.
      await page.evaluate(() => {
        const { createBot, botAct, PERSONAS } = window.__rbot;
        const duel = window.__duel;
        const root = document.querySelector('.garden-view');
        const canvas = root.querySelector('canvas');
        const bot = createBot(PERSONAS.sharp, 'copy');
        window.__seen = [];
        window.__lead = [];
        new MutationObserver(() => {
          for (const c of document.querySelectorAll('#callouts .callout')) if (!window.__seen.includes(c.textContent)) window.__seen.push(c.textContent);
        }).observe(document.getElementById('callouts'), { childList: true, subtree: true, characterData: true });
        // Bramble's lead lines (fox tag with class "say"), with the run time they showed.
        const tag = document.getElementById('fox-tag');
        new MutationObserver(() => {
          if (tag.classList.contains('say') && !tag.hidden) {
            const t = `${((duel.run?.t ?? 0) / 1000).toFixed(1)}s ${tag.firstElementChild.textContent}`;
            if (window.__lead.at(-1) !== t) window.__lead.push(t);
          }
        }).observe(tag, { attributes: true, childList: true, subtree: true, characterData: true });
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
      const shotWhen = (fn, name, timeout, delay = 0) => page.waitForFunction(fn, null, { timeout, polling: 'raf' }).then(() => page.waitForTimeout(delay)).then(() => shot(page, name).then(() => true)).catch(() => false);
      const passShot = res === 'win' ? await shotWhen(() => [...document.querySelectorAll('#callouts .callout')].some((c) => c.textContent.startsWith('Passed')), `copy-pass-${w}x${h}`, 46000, 300) : false;
      // The lead chip once its 0.4 s pop-in is over (a shot at its first frame caught it half faded in).
      const leadShot = await page.waitForFunction(() => { const g = document.getElementById('fox-tag'); return g.classList.contains('say') && !g.hidden; }, null, { timeout: 40000, polling: 'raf' }).then(() => page.waitForTimeout(450)).then(() => shot(page, res === 'win' ? `copy-lead-${w}x${h}` : `copy-lead-loss-${w}x${h}`).then(() => true)).catch(() => false);
      // HUD: the rival's name whole (no ellipsis), clear of the score.
      const hudName = await page.evaluate(() => {
        const n = document.getElementById('rival-name');
        const s = document.getElementById('rival-score').getBoundingClientRect();
        const r = n.getBoundingClientRect();
        return { text: n.textContent, font: getComputedStyle(n).fontSize, wrap: n.classList.contains('wrap'), cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1, overlapsScore: r.bottom > s.top + 1 };
      });
      await page.waitForFunction(() => (window.__duel.run?.t ?? 0) > 22000 || window.__duel.mode === 'ended', null, { timeout: 46000, polling: 'raf' });
      await shot(page, `crate-play-${w}x${h}`, { x: 0, y: h * 0.45, width: w, height: h * 0.55 });
      const bar = await page.locator('#bottom').boundingBox();
      if (bar) await shot(page, `crate-hud-${w}x${h}`, { x: bar.x, y: bar.y, width: bar.width, height: bar.height });
      await page.locator('#result:not(.hidden)').waitFor({ timeout: 60000 });
      await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1300);
      await shot(page, `copy-result-${res}-${w}x${h}`);
      results[`run-${res}-${w}`] = { hudName, passShot, leadShot, lead: await page.evaluate(() => window.__lead), callouts: await page.evaluate(() => window.__seen), next: await text(page, 'result-next'), title: await text(page, 'result-title'), margin: await text(page, 'result-margin'), cut: await overflow(page, '#result .btn, #result-next') };
      await ctx.close();
    }
  }
} catch (err) {
  errors.push(`script: ${err.stack ?? err}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 1));
console.log('errors', errors);
