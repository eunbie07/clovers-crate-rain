// Scripted Rabbit Run players for balance sims, tests and the capture tools. Pure and deterministic.
//
// A persona plans each crest's column with the house ghost's own move search (taking its
// second-best placement with probability `slack`), only after `thinkMs` of looking at the new piece,
// runs there, and once the crest locks steps aside after `reactMs`. It also lures boulders to the
// lowest column when it can and never walks into a column something is about to land in.
// 'greedy' stays under a falling crest until the last moment; 'still' never moves.

import { chooseHouseMove } from '../shared/gen/bot.ts';
import { createRng, type Rng } from '../shared/gen/rng.ts';
import { heights, input, rabbitCol, stunned, type RabbitRun } from './run.ts';

export type Persona = { name: string; slack: number; thinkMs: number; reactMs: number; lure: boolean; greedy: boolean; still: boolean };

export const PERSONAS: Record<string, Persona> = {
  sharp: { name: 'sharp', slack: 0.15, thinkMs: 250, reactMs: 200, lure: true, greedy: false, still: false },
  average: { name: 'average', slack: 0.4, thinkMs: 450, reactMs: 250, lure: true, greedy: false, still: false },
  novice: { name: 'novice', slack: 0.6, thinkMs: 650, reactMs: 320, lure: false, greedy: false, still: false },
  greedy: { name: 'greedy', slack: 0.4, thinkMs: 450, reactMs: 250, lure: false, greedy: true, still: false },
  still: { name: 'still', slack: 0, thinkMs: 0, reactMs: 0, lure: false, greedy: false, still: true },
};

export type RabbitBot = {
  p: Persona;
  rng: Rng;
  react: number;
  plan: number | null;
  /** The crest landing time the current plan was made after (-1: none yet). */
  planAfter: number;
  readyAt: number;
  lastLand: number;
};

export const createBot = (p: Persona, seed: string): RabbitBot => ({
  p,
  rng: createRng(seed, `rabbit-bot:${p.name}`),
  react: p.reactMs,
  plan: null,
  planAfter: -2,
  readyAt: 0,
  lastLand: -1,
});

/** Columns where something lands within `ms` from now (the falling crest, or a locked stone). */
const danger = (run: RabbitRun, ms: number): Set<number> => {
  const out = new Set<number>();
  if (run.crest.falling && run.crest.landT - run.t <= ms) out.add(run.crest.col);
  for (const m of run.aims) if (m.locked && m.landT - run.t <= ms) out.add(m.col);
  return out;
};

/** Sets the rabbit's goal for this tick. Call once per tick before stepping the run. */
export const botAct = (bot: RabbitBot, run: RabbitRun): void => {
  const p = bot.p;
  if (p.still || run.game.over || stunned(run)) return;
  const g = run.game;
  const t = run.t;
  const here = rabbitCol(run);
  const cols = g.rules.cols;

  // Each new piece: look at it for thinkMs, then commit to a column.
  const lastLand = run.crest.falling ? run.crest.lockT : run.stats.drops;
  if (!run.crest.falling && bot.planAfter !== lastLand) {
    bot.planAfter = lastLand;
    bot.readyAt = t + p.thinkMs + bot.rng.int(150);
    bot.plan = null;
    bot.react = p.reactMs + bot.rng.int(100) - 40;
  }
  if (bot.plan === null && t >= bot.readyAt && !run.crest.falling) {
    const rank = bot.rng.next() < p.slack ? 1 : 0;
    bot.plan = chooseHouseMove(g.rules, g.board, g.queue, false, rank);
  }

  let goal = run.rabbit.goal;
  if (bot.plan !== null && !run.crest.falling) goal = bot.plan;

  // Boulders about to lock: stand over the lowest column for the lock (unless the crest needs him).
  if (p.lure) {
    const soon = run.aims.some((m) => !m.locked && m.lockT - t < 200 && m.lockT > t);
    const crestSoon = !run.crest.falling && run.nextLockT - t < 350;
    if (soon && !crestSoon) {
      const h = heights(run);
      let low = 0;
      for (let c = 1; c < cols; c++) if ((h[c] ?? 0) < (h[low] ?? 0)) low = c;
      goal = low;
    }
  }

  // Threats, seen after the reaction delay: leave (and keep out of) columns about to be hit.
  const reactTo = p.greedy ? run.crest.landT - run.crest.lockT - 15 : bot.react;
  const threat = new Set<number>();
  if (run.crest.falling && t - run.crest.lockT >= reactTo) threat.add(run.crest.col);
  for (const m of run.aims) if (m.locked && t - m.lockT >= (p.greedy ? 700 : bot.react)) threat.add(m.col);
  for (const c of danger(run, run.tun.stepMs * 2 + 30)) if (c !== here) threat.add(c);
  if (threat.has(goal)) {
    let best = -1;
    let bestD = Infinity;
    for (let c = 0; c < cols; c++) {
      if (threat.has(c)) continue;
      const d = Math.abs(c - here) * 10 + Math.abs(c - (bot.plan ?? here));
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best >= 0) goal = best;
  }
  if (run.rabbit.goal !== goal) input(run, { kind: 'goal', col: goal });
};
