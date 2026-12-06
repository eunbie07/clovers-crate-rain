// Bots. chooseBotMove: plain 2-ply greedy (attentive-beginner proxy).
// House ghost: 2-ply search over the visible pieces that builds chain setups and times its
// attacks around the cooldown, with a seeded think-time jitter. Deterministic for a given seed.

import { columnHeight, maxHeight, simulateDrop, type Board } from '../engine/board.ts';
import { advance, applyInput, createGame, getTimeline } from '../engine/game.ts';
import type { Rules } from '../engine/rules.ts';
import type { Timeline } from '../engine/timeline.ts';
import { createRng } from './rng.ts';

/** Mean house-ghost think time per move; each move draws from BOT_THINK_MS +- BOT_THINK_JITTER_MS. */
export const BOT_THINK_MS = 1050;
export const BOT_THINK_JITTER_MS = 250;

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
export const chooseHouseMove = (rules: Rules, board: Board, queue: number[], attackReady: boolean): number | null => {
  const [current = 0, next = 0, third = 0] = queue;
  const allColors = Array.from({ length: rules.colors }, (_, i) => i);
  let bestCol: number | null = null;
  let best = -Infinity;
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
    if (bestHere > best) {
      best = bestHere;
      bestCol = c1;
    }
  }
  return bestCol;
};

/** Reruns with another seeded think-time stream if a run ends in KO: the house ghost must survive. */
const HOUSE_ATTEMPTS = 4;

const playHouse = (rules: Rules, seed: string, attempt: number): Timeline => {
  const s = createGame(rules, seed);
  const think = createRng(seed, `house-think:${attempt}`);
  const thinkMs = (): number => BOT_THINK_MS - BOT_THINK_JITTER_MS + think.int(2 * BOT_THINK_JITTER_MS + 1);
  let lastAttack: number | null = null;
  let t = thinkMs();
  while (!s.over && t <= rules.durationMs) {
    advance(s, t);
    if (s.over) break;
    // Ready if the cooldown will have elapsed by the time a chain resolves (~2 steps after the drop).
    const attackReady = lastAttack === null || t + 2 * rules.chainStepMs - lastAttack >= rules.attackCooldownMs;
    const col = chooseHouseMove(rules, s.board, s.queue, attackReady);
    if (col === null) {
      t += thinkMs();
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
    t = (ended !== null && ended > t ? ended : t) + thinkMs();
  }
  advance(s, rules.durationMs);
  return getTimeline(s);
};

/** Plays a full game with the house bot (no opponent) and returns its timeline. */
export const generateHouseTimeline = (rules: Rules, seed: string): Timeline => {
  let tl = playHouse(rules, seed, 0);
  for (let attempt = 1; attempt < HOUSE_ATTEMPTS && tl.final.reason === 'KO'; attempt++) {
    tl = playHouse(rules, seed, attempt);
  }
  return tl;
};
