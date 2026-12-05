// House ghost bot: fixed tempo, 2-ply greedy search. Deterministic for a given seed.

import { maxHeight, simulateDrop, type Board } from '../engine/board.ts';
import { advance, applyInput, createGame, getTimeline } from '../engine/game.ts';
import type { Rules } from '../engine/rules.ts';
import type { Timeline } from '../engine/timeline.ts';

export const BOT_THINK_MS = 1000;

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

/** Plays a full game with the bot (no opponent) and returns its timeline. */
export const generateHouseTimeline = (rules: Rules, seed: string): Timeline => {
  const s = createGame(rules, seed);
  let t = BOT_THINK_MS;
  while (!s.over && t <= rules.durationMs) {
    advance(s, t);
    if (s.over) break;
    const col = chooseBotMove(rules, s.board, s.queue[0] ?? 0, s.queue[1] ?? 0);
    if (col === null) {
      t += BOT_THINK_MS;
      continue;
    }
    applyInput(s, col, t);
    // Wait for the resolution (if any) to finish, then think for BOT_THINK_MS.
    while (s.res && !s.over) advance(s, s.res.nextT);
    const ended = s.lastResolveEnd;
    t = (ended !== null && ended > t ? ended : t) + BOT_THINK_MS;
  }
  advance(s, rules.durationMs);
  return getTimeline(s);
};
