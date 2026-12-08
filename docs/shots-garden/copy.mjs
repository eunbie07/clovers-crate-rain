// Screenshots for the copy diet and the clover crate (copy-*.png, crate-*.png), /api/* stubbed.
// Usage (repo root, after npm run build): node --experimental-strip-types docs/shots-garden/copy.mjs [start|run]
import { chromium } from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { twistForDay } from '../../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../../src/shared/gen/bot.ts';

const OUT = new URL('.', import.meta.url).pathname;
const PORT = 8795;
const only = new Set(process.argv.slice(2));
const want = (k) => only.size === 0 || only.has(k);
const DAY = Math.floor(Date.now() / 86_400_000);
const { id: twist, rules } = twistForDay(DAY);
const seed = `day-${DAY}`;
const house = generateHouseTimeline(rules, seed);
const early = house.events.filter((e) => e.t < 6000);
/** A rival who scores early then stops: the player passes them. */
const passable = { ...house, events: early, final: { ...house.final, score: early.at(-1)?.scoreAfter ?? 0 } };
const strong = { ...house, events: [], final: { ...house.final, score: 2_400 } };
const errors = [];
const results = {};
const AVATAR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#ff4500"/><circle cx="20" cy="18" r="9" fill="#fff"/></svg>')}`;
const LONG = 'Sproutqueen_of_the_Long_Names';

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'dist/client'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal'] });

const today = (over = {}) => ({
  type: 'today', houseScore: house.final.score, day: new Date(DAY * 86_400_000).toISOString().slice(0, 10), dayIndex: DAY, twist, seed,
  rulesVer: rules.ver, champion: null, house, playsLeft: 3, username: 'tester', dayNumber: 3, total: 12, streak: 2, bestStreak: 4,
  threadId: null, threadUrl: null, subreddit: 'CratesRain', subscribed: false, yesterday: null, ...over,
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
      for (const [kind, over] of [['house', {}], ['user', { champion: { username: LONG, score: 1222, ver: 2, timeline: house }, championAvatar: null, house: null }], ['avatar', { champion: { username: 'sproutqueen', score: 1222, ver: 2, timeline: house }, championAvatar: AVATAR, house: null }]]) {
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
    for (const [w, h, opp, oppName, submit] of [
      [390, 844, passable, 'House Champion', (s) => ({ type: 'submit', result: 'took_throne', beatOpponent: true, yourScore: s, throneScore: s, rank: 1, champion: { username: 'tester', score: s, ver: 1 }, playsLeft: 2, streak: 2, bestStreak: 4, playersToday: 9 })],
      [315, 640, strong, LONG, (s) => ({ type: 'submit', result: 'defended', beatOpponent: false, yourScore: s, throneScore: 2400, rank: 5, champion: { username: LONG, score: 2400, ver: 1 }, playsLeft: 1, streak: 1, bestStreak: 1, playersToday: 9 })],
    ]) {
      const { ctx, page } = await open(w, h, api({ opponent: opp, opponentName: oppName, submit }));
      await page.waitForTimeout(1500);
      await page.click('#start-btn');
      const seen = [];
      let passShot = false;
      let crateShot = false;
      const end = Date.now() + 52000;
      let i = 0;
      const pat = [0, 5, 2, 4, 1, 3];
      while (Date.now() < end && !(await page.locator('#result:not(.hidden)').count())) {
        const c = await page.evaluate(() => document.querySelector('#callouts .callout')?.textContent ?? null);
        if (c && !seen.includes(c)) seen.push(c);
        if (c?.startsWith('Passed') && !passShot) {
          passShot = true;
          await shot(page, `copy-pass-${w}x${h}`);
        }
        if (!crateShot && Date.now() > end - 30000) {
          crateShot = true;
          await shot(page, `crate-play-${w}x${h}`, { x: 0, y: h * 0.45, width: w, height: h * 0.55 });
          const bar = await page.locator('#bottom').boundingBox();
          await shot(page, `crate-hud-${w}x${h}`, { x: bar.x, y: bar.y, width: bar.width, height: bar.height });
        }
        const { xs, y } = await cols(page);
        await page.mouse.click(xs[pat[i++ % pat.length]], y);
        await page.waitForTimeout(400);
      }
      await page.locator('#result:not(.hidden)').waitFor({ timeout: 20000 });
      await page.locator('#result-msg').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1300);
      await shot(page, `copy-result-${w === 390 ? 'win' : 'loss'}-${w}x${h}`);
      results[`run-${w}`] = { callouts: seen, next: await text(page, 'result-next'), title: await text(page, 'result-title'), margin: await text(page, 'result-margin'), cut: await overflow(page, '#result .btn, #result-next') };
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
