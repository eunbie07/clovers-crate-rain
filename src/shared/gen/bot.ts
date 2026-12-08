// Bots. chooseBotMove: plain 2-ply greedy (attentive-beginner proxy).
// House ghost: 2-ply search over the visible pieces that builds chain setups and times its
// attacks around the cooldown, with a seeded think-time jitter. Deterministic for a given seed.
// Strength is tuned for newcomers (tools/house-bot-eval.ts): a slow tempo while the attack cools down,
// a quicker one when it can fire, and seeded "slack" (second-best placement) during cooldowns.

import { columnHeight, maxHeight, simulateDrop, type Board } from '../engine/board.ts';
import { advance, applyInput, createGame, getTimeline } from '../engine/game.ts';
import type { Rules } from '../engine/rules.ts';
import type { Timeline } from '../engine/timeline.ts';
import { createRng } from './rng.ts';

/** Base house-ghost think time per move; each move draws from BOT_THINK_MS +- BOT_THINK_JITTER_MS (then scaled). */
export const BOT_THINK_MS = 5000;
export const BOT_THINK_JITTER_MS = 500;
/** Per-move probability (seeded) that the house ghost takes its second-best placement instead of the best. */
export const BOT_SLACK = 0.5;
/** Think-time multiplier while the attack cooldown is (about to be) ready: the ghost hurries to fire. */
export const BOT_READY_THINK_FACTOR = 0.5;

/** House-ghost strength knobs (defaults are the shipped values; overridable for tools/house-bot-eval.ts). */
export type HouseTuning = { thinkMs: number; jitterMs: number; slack: number; readyFactor: number };
export const HOUSE_TUNING: HouseTuning = {
  thinkMs: BOT_THINK_MS,
  jitterMs: BOT_THINK_JITTER_MS,
  slack: BOT_SLACK,
  readyFactor: BOT_READY_THINK_FACTOR,
};

type Score = [number, number, number];

const better = (a: Score, b: Score): boolean => {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
};

/**
 * Picks a column using current + next piece. Maximizes (max chain, gems popped, -stack height);
 * ties go to the lowest column. Returns null when every column is full.
 */
export const chooseBotMove = (rules: Rules, board: Board, current: number, next: number): number | null => {
  let bestCol: number | null = null;
  let best: Score = [-1, -1, -Infinity];
  for (let c1 = 0; c1 < rules.cols; c1++) {
    const s1 = simulateDrop(board, c1, current, rules.minMatch);
    if (!s1.ok) continue;
    let bestHere: Score = [s1.chain, s1.popped, -maxHeight(s1.board)];
    for (let c2 = 0; c2 < rules.cols; c2++) {
      const s2 = simulateDrop(s1.board, c2, next, rules.minMatch);
      if (!s2.ok) continue;
      const sc: Score = [Math.max(s1.chain, s2.chain), s1.popped + s2.popped, -maxHeight(s2.board)];
      if (better(sc, bestHere)) bestHere = sc;
    }
    if (better(bestHere, best)) {
      best = bestHere;
      bestCol = c1;
    }
  }
  return bestCol;
};

/** Value of one resolution. Attack-sized chains are worth far more while the attack cooldown is ready. */
const resolutionValue = (rules: Rules, chain: number, popped: number, attackReady: boolean): number => {
  if (chain >= rules.attackMinChain) return (attackReady ? 120 : 25) * chain + 2 * popped;
  return chain > 0 ? popped : 0;
};

/** Height safety: penalize tall columns progressively (rises push everything up a row). */
const heightPenalty = (rules: Rules, b: Board): number => {
  let p = 0;
  for (let c = 0; c < rules.cols; c++) {
    const over = columnHeight(b, c) - (rules.rows - 6);
    if (over > 0) p += over * over * 20;
  }
  if (maxHeight(b) >= rules.rows - 1) p += 2000;
  return p;
};

/** Best chain any single gem (of `colors`) could trigger on b: how "loaded" the board is. */
const setupPotential = (rules: Rules, b: Board, colors: number[]): number => {
  let best = 0;
  for (const color of colors) {
    for (let c = 0; c < rules.cols; c++) {
      const s = simulateDrop(b, c, color, rules.minMatch);
      if (s.ok && s.chain > best) best = s.chain;
    }
  }
  return best;
};

/**
 * House-ghost move: searches every placement of the current and next piece, valuing chains of
 * attackMinChain+ (strongly while attackReady), a loaded board for the third piece / any color,
 * and stack safety. Ties go to the lowest column. Returns null when every column is full.
 */
export const chooseHouseMove = (rules: Rules, board: Board, queue: number[], attackReady: boolean, rank = 0): number | null => {
  const [current = 0, next = 0, third = 0] = queue;
  const allColors = Array.from({ length: rules.colors }, (_, i) => i);
  const ranked: { col: number; v: number }[] = [];
  for (let c1 = 0; c1 < rules.cols; c1++) {
    const s1 = simulateDrop(board, c1, current, rules.minMatch);
    if (!s1.ok) continue;
    // Firing an attack restarts the cooldown: a second attack-sized chain in this line is worth less.
    const fired = attackReady && s1.chain >= rules.attackMinChain;
    const v1 = resolutionValue(rules, s1.chain, s1.popped, attackReady);
    let bestHere = v1 - heightPenalty(rules, s1.board);
    for (let c2 = 0; c2 < rules.cols; c2++) {
      const s2 = simulateDrop(s1.board, c2, next, rules.minMatch);
      if (!s2.ok) continue;
      const v2 = resolutionValue(rules, s2.chain, s2.popped, attackReady && !fired);
      const known = setupPotential(rules, s2.board, [third]);
      const any = setupPotential(rules, s2.board, allColors);
      const potential = (known >= rules.attackMinChain ? 30 * known : 0) + (any >= rules.attackMinChain ? 12 * any : 0);
      const v = v1 + v2 + potential - heightPenalty(rules, s2.board);
      if (v > bestHere) bestHere = v;
    }
    ranked.push({ col: c1, v: bestHere });
  }
  // Stable sort keeps the lowest column first among ties.
  ranked.sort((a, b) => b.v - a.v);
  const pick = ranked[Math.min(rank, ranked.length - 1)];
  return pick ? pick.col : null;
};

/**
 * Reruns with other seeded think/slack streams if a run ends in KO (the house ghost must survive) or,
 * with rules.houseMinScore (r3), scores below that floor (so a lucky mindless run cannot beat it).
 * The final attempt plays at the old brisk tempo without slack as a safety net.
 */
const HOUSE_ATTEMPTS = 6;
const SAFETY_TUNING: HouseTuning = { thinkMs: 1050, jitterMs: 250, slack: 0, readyFactor: 1 };
/** Slack is only taken while the stack is comfortably low (no blunders near the top). */
const SLACK_MAX_HEIGHT_MARGIN = 4;
/** Within this many rows of the top the ghost thinks URGENT_THINK_FACTOR times as long (i.e. faster). */
const URGENT_HEIGHT_MARGIN = 4;
const URGENT_THINK_FACTOR = 0.6;

const playHouse = (rules: Rules, seed: string, attempt: number, tuning: HouseTuning): Timeline => {
  const s = createGame(rules, seed);
  const think = createRng(seed, `house-think:${attempt}`);
  const slack = createRng(seed, `house-slack:${attempt}`);
  let lastAttack: number | null = null;
  // Like a person under pressure, the ghost plays faster once its stack gets tall; it also hurries
  // (readyFactor) when its attack will be off cooldown by the next move.
  const thinkMs = (now: number): number => {
    let ms = tuning.thinkMs - tuning.jitterMs + think.int(2 * tuning.jitterMs + 1);
    if (lastAttack === null || now + ms - lastAttack >= rules.attackCooldownMs) ms *= tuning.readyFactor;
    if (maxHeight(s.board) >= rules.rows - URGENT_HEIGHT_MARGIN) ms *= URGENT_THINK_FACTOR;
    return Math.round(ms);
  };
  let t = thinkMs(0);
  while (!s.over && t <= rules.durationMs) {
    advance(s, t);
    if (s.over) break;
    // Ready if the cooldown will have elapsed by the time a chain resolves (~2 steps after the drop).
    const attackReady = lastAttack === null || t + 2 * rules.chainStepMs - lastAttack >= rules.attackCooldownMs;
    // Slack only while the attack is cooling down, so the ghost still fires when it can.
    const relaxed = slack.next() < tuning.slack && !attackReady && maxHeight(s.board) < rules.rows - SLACK_MAX_HEIGHT_MARGIN;
    const col = chooseHouseMove(rules, s.board, s.queue, attackReady, relaxed ? 1 : 0);
    if (col === null) {
      t += thinkMs(t);
      continue;
    }
    applyInput(s, col, t);
    // Wait for the resolution (if any) to finish, then think.
    while (s.res && !s.over) advance(s, s.res.nextT);
    // Track attacks exactly like attacksFromTimeline (cooldown between accepted attacks).
    const last = s.timeline[s.timeline.length - 1];
    const cooled = lastAttack === null || (last !== undefined && last.t - lastAttack >= rules.attackCooldownMs);
    if (last && last.t >= t && last.chain >= rules.attackMinChain && cooled) lastAttack = last.t;
    const ended = s.lastResolveEnd;
    const from = ended !== null && ended > t ? ended : t;
    t = from + thinkMs(from);
  }
  advance(s, rules.durationMs);
  return getTimeline(s);
};

/** Plays a full game with the house bot (no opponent) and returns its timeline. */
export const generateHouseTimeline = (rules: Rules, seed: string, tuning: HouseTuning = HOUSE_TUNING): Timeline => {
  const weak = (t: Timeline): boolean => t.final.reason === 'KO' || t.final.score < (rules.houseMinScore ?? 0);
  let tl = playHouse(rules, seed, 0, tuning);
  for (let attempt = 1; attempt < HOUSE_ATTEMPTS && weak(tl); attempt++) {
    tl = playHouse(rules, seed, attempt, attempt === HOUSE_ATTEMPTS - 1 ? SAFETY_TUNING : tuning);
  }
  return tl;
};
