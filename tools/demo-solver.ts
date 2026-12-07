// Demo tap plan for the Devpost video: a beam search over drops against today's house ghost that
// beats its score with no KO, shows a 3+ chain and smashes at least one incoming boulder.
// Uses the same day/seed/twist/ghost as the offline client (src/client/data.ts offlineToday).
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/demo-solver.ts \
//        [YYYY-MM-DD=2026-12-07] [beam=48] [eventsOut.json] > docs/submission/demo-plan.json
// Prints the plan JSON [{t, col}] (t = game ms since the run started) to stdout, stats to stderr.
// eventsOut (optional) gets the plan's key moments (chain pops, incoming boulders, smashes) for capture.mjs.

import { columnHeight, maxHeight } from '../src/shared/engine/board.ts';
import { advance, applyInput, createGame, type GameEvent, type GameState } from '../src/shared/engine/game.ts';
import { twistForDay, type Rules } from '../src/shared/engine/rules.ts';
import type { Timeline } from '../src/shared/engine/timeline.ts';
import { generateHouseTimeline } from '../src/shared/gen/bot.ts';
import { writeFileSync } from 'node:fs';
import { createRng } from '../src/shared/gen/rng.ts';

type Tap = { t: number; col: number };
type Stats = { score: number; maxChain: number; blocked: number; ko: boolean };

const DATE = process.argv[2] ?? '2026-12-07';
const BEAM = Number(process.argv[3] ?? 48);
/** Min gap between taps (human pacing), wait after a chain settles, and clearance from clock events. */
const PACE_MS = 560;
const SETTLE_MS = 160;
const MARGIN_MS = 140;
/** Last tap no later than this before the clock ends (the final resolution still scores). */
const END_GUARD_MS = 400;

const day = Math.floor(Date.parse(`${DATE}T12:00:00Z`) / 86_400_000);
const { id: twistId, rules } = twistForDay(day);
const seed = `day-${day}`;
const ghost: Timeline = generateHouseTimeline(rules, seed);

const tally = (st: Stats, evs: GameEvent[]): void => {
  for (const e of evs) {
    if (e.type === 'resolveEnd') st.maxChain = Math.max(st.maxChain, e.chain);
    else if (e.type === 'stonesBlocked') st.blocked += e.count;
    else if (e.type === 'ko') st.ko = true;
  }
};

/** Replays a plan; each tap's resolution is run to completion. Returns the state at the last settle. */
const replay = (plan: Tap[], jitter: number[] | null = null): { s: GameState; st: Stats } => {
  const s = createGame(rules, seed, { opponent: ghost });
  const st: Stats = { score: 0, maxChain: 0, blocked: 0, ko: false };
  plan.forEach((p, i) => {
    if (s.over) return;
    tally(st, applyInput(s, p.col, p.t + (jitter?.[i] ?? 0)));
    while (s.res && !s.over) tally(st, advance(s, s.res.nextT));
  });
  st.score = s.score;
  return { s, st };
};

const finishStats = (plan: Tap[], jitter: number[] | null = null): Stats => {
  const { s, st } = replay(plan, jitter);
  tally(st, advance(s, rules.durationMs));
  st.score = s.score;
  return st;
};

/** Clock events a tap should not sit next to (so real-browser timing jitter cannot reorder them). */
const hazards = (s: GameState, r: Rules): number[] => {
  const out: number[] = [];
  for (let k = 0; k < 3; k++) out.push(s.nextRiseT + k * r.riseIntervalMs);
  for (const a of s.attacks) out.push(a.arriveT, a.deadline);
  return out;
};

const schedule = (s: GameState, earliest: number): number => {
  let t = earliest;
  const hz = hazards(s, rules);
  for (let moved = true; moved; ) {
    moved = false;
    for (const h of hz) {
      if (Math.abs(t - h) < MARGIN_MS) {
        t = h + MARGIN_MS;
        moved = true;
      }
    }
  }
  return t;
};

const heightPenalty = (r: Rules, s: GameState): number => {
  let p = 0;
  for (let c = 0; c < r.cols; c++) {
    const over = columnHeight(s.board, c) - (r.rows - 6);
    if (over > 0) p += over * over * 25;
  }
  if (maxHeight(s.board) >= r.rows - 2) p += 1500;
  // Boulders still in flight will land on top.
  for (const a of s.pending) p += a.remaining * 12;
  return p;
};

const value = (s: GameState, st: Stats): number =>
  st.score + 20 * st.blocked + (st.maxChain >= 3 ? 150 : 0) - heightPenalty(rules, s);

type Node = { plan: Tap[]; nextT: number; v: number; st: Stats; key: string };

let beam: Node[] = [{ plan: [], nextT: 900, v: 0, st: { score: 0, maxChain: 0, blocked: 0, ko: false }, key: '' }];
const done: Node[] = [];
while (beam.length) {
  const kids = new Map<string, Node>();
  for (const n of beam) {
    const base = replay(n.plan).s;
    const t = schedule(base, Math.max(n.nextT, base.t));
    if (t > rules.durationMs - END_GUARD_MS || base.over) {
      done.push(n);
      continue;
    }
    for (let col = 0; col < rules.cols; col++) {
      const plan = [...n.plan, { t, col }];
      const { s, st } = replay(plan);
      if (st.ko || s.over) continue;
      const last = s.lastResolveEnd !== null && s.lastResolveEnd > t ? s.lastResolveEnd + SETTLE_MS : t;
      const nextT = Math.max(t + PACE_MS, last);
      const key = `${s.board.cells.join(',')}|${s.queue.join('')}|${s.score}|${Math.round(nextT / 100)}`;
      const v = value(s, st);
      const prev = kids.get(key);
      if (!prev || prev.v < v) kids.set(key, { plan, nextT, v, st, key });
    }
  }
  beam = [...kids.values()].sort((a, b) => b.v - a.v).slice(0, BEAM);
}

/** Robustness: real taps land a little late (setTimeout/frame jitter), occasionally early. */
const robust = (plan: Tap[], trials = 200): { minScore: number; fails: number } => {
  const rng = createRng('demo-jitter', String(plan.length));
  let minScore = Infinity;
  let fails = 0;
  for (let i = 0; i < trials; i++) {
    const jitter = plan.map(() => Math.round(-30 + rng.next() * 110));
    const st = finishStats(plan, jitter);
    minScore = Math.min(minScore, st.score);
    if (st.ko || st.score <= ghost.final.score || st.maxChain < 3 || st.blocked < 1) fails++;
  }
  return { minScore, fails };
};

const ranked = done
  .map((n) => ({ n, st: finishStats(n.plan) }))
  .filter(({ st }) => !st.ko && st.score > ghost.final.score && st.maxChain >= 3 && st.blocked >= 1)
  .sort((a, b) => b.st.score - a.st.score);

let pick: { n: Node; st: Stats; r: { minScore: number; fails: number } } | null = null;
for (const c of ranked.slice(0, 12)) {
  const r = robust(c.n.plan);
  if (!pick || r.fails < pick.r.fails || (r.fails === pick.r.fails && r.minScore > pick.r.minScore)) pick = { ...c, r };
  if (r.fails === 0) break;
}
if (!pick) {
  console.error(`no plan beats ${ghost.final.score} (candidates ${done.length})`);
  process.exit(1);
}
console.error(
  `day ${day} (${DATE}) seed ${seed} twist ${twistId} ghost ${ghost.final.score} | ` +
    `plan taps ${pick.n.plan.length} score ${pick.st.score} maxChain ${pick.st.maxChain} blocked ${pick.st.blocked} ` +
    `ko ${pick.st.ko} | jitter[-30,+80]ms x200: fails ${pick.r.fails} minScore ${pick.r.minScore}`
);
console.log(JSON.stringify(pick.n.plan));

const eventsOut = process.argv[4];
if (eventsOut) {
  const s = createGame(rules, seed, { opponent: ghost });
  const evs: GameEvent[] = [];
  for (const p of pick.n.plan) evs.push(...applyInput(s, p.col, p.t));
  evs.push(...advance(s, rules.durationMs));
  type Moment = { t: number; type: string; step?: number; score?: number };
  const moments = evs.flatMap((e): Moment[] =>
    e.type === 'pop'
      ? [{ t: e.t, type: 'pop', step: e.step, score: e.score }]
      : e.type === 'attackIncoming' || e.type === 'stonesBlocked' || e.type === 'stonesLand' || e.type === 'end'
        ? [{ t: e.t, type: e.type }]
        : []
  );
  writeFileSync(eventsOut, JSON.stringify({ day, seed, twistId, ghostScore: ghost.final.score, score: s.score, moments }));
}
