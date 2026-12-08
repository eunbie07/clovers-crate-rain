// Dev-only harness for the flat view (not in devvit.json): mounts createFlatView with a mocked host
// so Playwright can capture it and play full runs with real touch taps.
//   ?day=r2|r3  &twist=<TwistId>  &attract=<fraction of the height covered by the start sheet>
// window.__fh: results, validation, the bot's wanted column, and helpers for the capture script.

import '../../src/client/fonts-game.css';
import { createFlatView, flatDebug } from '../../src/client/flatview';
import type { Today } from '../../src/client/data';
import type { RunResult } from '../../src/client/run';
import { HOUSE_LABEL } from '../../src/shared/api';
import { rulesForTwist, rulesVersionForDay, twistForDay, type TwistId } from '../../src/shared/engine/rules';
import { validateTimeline } from '../../src/shared/engine/timeline';
import { generateHouseTimeline } from '../../src/shared/gen/bot';
import { botAct, createBot, PERSONAS, type RabbitBot } from '../../src/rabbit/bot';
import type { RabbitRun } from '../../src/rabbit/run';

const q = new URLSearchParams(location.search);
const R2_DAY = Math.floor(Date.UTC(2026, 11, 8) / 86_400_000);
const R3_DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);
const day = q.get('day') === 'r3' ? R3_DAY : R2_DAY;
const base = twistForDay(day);
const twistId = (q.get('twist') as TwistId | null) ?? base.id;
const rules = q.get('twist') ? rulesForTwist(twistId, rulesVersionForDay(day)) : base.rules;
const seed = `day-${day}`;
const ghost = generateHouseTimeline(rules, seed);
const today: Today = {
  day, seed, twistId, rules, ghost, ghostName: HOUSE_LABEL, ghostUser: HOUSE_LABEL, ghostAvatar: null, online: false, playsLeft: 3,
  username: null, dayNumber: day - R2_DAY + 2, total: 0, streak: 0, bestStreak: 0, subreddit: null, subscribed: false, threadUrl: null,
  houseScore: ghost.final.score, yesterday: null,
};

const results: { result: RunResult; valid: string }[] = [];
const log: string[] = [];
let ready = 0;
const stage = document.getElementById('stage') as HTMLElement;
const view = createFlatView(stage, today, {
  onReady: () => ready++,
  onRunEnd: (result) => {
    const v = validateTimeline(JSON.parse(JSON.stringify(result.timeline)), rules);
    results.push({ result, valid: v.ok ? 'ok' : v.error });
  },
  onSundown: () => log.push('sundown'),
  onBlur: () => log.push('blur'),
  onFail: (reason) => log.push(`fail:${reason}`),
});

const attract = Number(q.get('attract') ?? '0');
if (attract > 0) {
  const sheet = document.getElementById('sheet') as HTMLElement;
  sheet.hidden = false;
  const h = Math.round(innerHeight * attract);
  sheet.style.height = `${h}px`;
  sheet.textContent = 'Start sheet';
  view.setAttract?.(true, h);
}

let bot: RabbitBot | null = null;
/** The column a bot persona would run to now (decided on a probe copy; the real run is untouched). */
const want = (): number | null => {
  const sim = flatDebug.sim;
  if (!sim || !bot || sim.mode !== 'playing') return null;
  const run = sim.run;
  const probe: RabbitRun = { ...run, rabbit: { ...run.rabbit } };
  botAct(bot, probe);
  return probe.rabbit.goal;
};

/** In-page autoplay (screenshots only): the bot's goal is tapped through the sim each frame. */
let auto = false;
const autoLoop = (): void => {
  if (auto) {
    const c = want();
    const sim = flatDebug.sim;
    if (c !== null && sim && sim.run.rabbit.goal !== c) sim.tap(c);
  }
  requestAnimationFrame(autoLoop);
};
requestAnimationFrame(autoLoop);

Object.assign(window, {
  __fh: {
    view,
    results,
    log,
    ready: () => ready,
    start: (persona = 'sharp') => {
      const p = PERSONAS[persona];
      bot = p ? createBot(p, seed) : null;
      view.startRun();
    },
    want,
    auto: (on: boolean) => (auto = on),
    sim: () => flatDebug.sim,
    state: () => {
      const sim = flatDebug.sim;
      if (!sim) return null;
      const s = sim.run.game;
      return { mode: sim.mode, t: sim.run.t, score: s.score, over: s.over, stunned: sim.run.t < sim.run.rabbit.stunUntil, pending: s.pending.filter((a) => a.remaining > 0).map((a) => ({ arriveT: a.arriveT, deadline: a.deadline, n: a.remaining })), next: s.attacks[s.nextAttack]?.arriveT ?? null, falling: sim.run.crest.falling };
    },
  },
});
