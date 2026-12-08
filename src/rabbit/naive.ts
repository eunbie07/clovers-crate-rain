// Naive first-time player for pop-frequency sims and tests (not used by the game). Pure and deterministic.
//
// After each crate lands it looks at the next crate for about `thinkMs` (0.9 s), then walks to a column
// where that crate makes an immediate match (the biggest one), or to a random column when none does.
// It sidesteps a falling crate or a locked boulder about `reactMs` after the lock, to a random free
// neighbour. No lookahead, no luring, no chain building.

import { simulateDrop } from '../shared/engine/board.ts';
import { createRng, type Rng } from '../shared/gen/rng.ts';
import { input, rabbitCol, stunned, type RabbitRun } from './run.ts';

export type NaiveTuning = { thinkMs: number; jitterMs: number; reactMs: number };
export const NAIVE_TUNING: NaiveTuning = { thinkMs: 900, jitterMs: 150, reactMs: 450 };

export type NaiveBot = { tun: NaiveTuning; rng: Rng; planAfter: number; readyAt: number; plan: number | null; dodge: number | null };

export const createNaive = (seed: string, tun: NaiveTuning = NAIVE_TUNING): NaiveBot => ({
  tun,
  rng: createRng(seed, 'rabbit-naive'),
  planAfter: -1,
  readyAt: 0,
  plan: null,
  dodge: null,
});

/** The column where the current crate pops the most right away, or null when it pops nothing anywhere. */
export const greedyColumn = (run: RabbitRun): number | null => {
  const g = run.game;
  let best: number | null = null;
  let bestPopped = 0;
  for (let c = 0; c < g.rules.cols; c++) {
    const s = simulateDrop(g.board, c, g.queue[0] ?? 0, g.rules.minMatch);
    if (s.ok && s.chain > 0 && s.popped > bestPopped) {
      bestPopped = s.popped;
      best = c;
    }
  }
  return best;
};

/** Sets the rabbit's goal for this tick. Call once per tick before stepping the run. */
export const naiveAct = (bot: NaiveBot, run: RabbitRun): void => {
  if (run.game.over || stunned(run)) return;
  const t = run.t;
  const cols = run.game.rules.cols;
  const here = rabbitCol(run);
  if (!run.crest.falling && bot.planAfter !== run.stats.drops) {
    bot.planAfter = run.stats.drops;
    bot.readyAt = t + bot.tun.thinkMs - bot.tun.jitterMs + bot.rng.int(2 * bot.tun.jitterMs + 1);
    bot.plan = null;
    bot.dodge = null;
  }
  if (bot.plan === null && !run.crest.falling && t >= bot.readyAt) bot.plan = greedyColumn(run) ?? bot.rng.int(cols);
  let goal = run.rabbit.goal;
  if (bot.plan !== null && !run.crest.falling) goal = bot.plan;
  const threat = new Set<number>();
  if (run.crest.falling && t - run.crest.lockT >= bot.tun.reactMs) threat.add(run.crest.col);
  for (const m of run.aims) if (m.locked && t - m.lockT >= bot.tun.reactMs) threat.add(m.col);
  if (threat.has(goal)) {
    if (bot.dodge === null || threat.has(bot.dodge)) {
      const free = [here - 1, here + 1].filter((c) => c >= 0 && c < cols && !threat.has(c));
      bot.dodge = free.length > 0 ? (free[bot.rng.int(free.length)] ?? here) : here;
    }
    goal = bot.dodge;
  }
  if (run.rabbit.goal !== goal) input(run, { kind: 'goal', col: goal });
};
