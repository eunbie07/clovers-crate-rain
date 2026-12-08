// Daily side goal: one optional objective per UTC day, picked deterministically from the day index.
// Pure (no Devvit imports) so client, server and node --test share it. Never grants rewards.

import type { Timeline } from './engine/timeline.ts';
import { R3_START_DAY_INDEX } from './engine/rules.ts';

export type GoalId = 'chain4' | 'twoChain3' | 'score600' | 'safe' | 'combo130' | 'chain3score800' | 'score900' | 'danger5s' | 'combos2';

export type DailyGoal = { id: GoalId; text: string };

export const GOALS: readonly DailyGoal[] = [
  { id: 'chain4', text: 'Make a 4-chain' },
  { id: 'twoChain3', text: 'Make two 3+ chains' },
  { id: 'score600', text: 'Reach 600 pts' },
  { id: 'safe', text: 'Never let a column reach the danger zone' },
  { id: 'combo130', text: 'Hit a ×1.30 combo or more' },
];

/**
 * r3 days (from R3_START_DAY_INDEX): same rotation slots, thresholds retuned so a novice meets each
 * about half the time (tools/goal-sim.ts). r2 days keep GOALS.
 */
export const GOALS_R3: readonly DailyGoal[] = [
  { id: 'chain4', text: 'Make a 4-chain' },
  { id: 'chain3score800', text: 'Make a 3-chain and reach 800 pts' },
  { id: 'score900', text: 'Reach 900 pts' },
  { id: 'danger5s', text: 'Spend under 5s in the danger zone' },
  { id: 'combos2', text: 'Get 2 combos' },
];

/** Same anchor as the twist rotation (index 2026-12-07; display Day 1 is 2026-12-08). */
const GOAL_LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / 86_400_000);

/**
 * Goal for a UTC day index. Every block of 5 days shows each goal once; the order shifts by one
 * each block so a goal does not stay paired with the same twist (which also cycles every 5 days).
 */
export const dailyGoal = (dayIndex: number): DailyGoal => {
  const list = Math.floor(dayIndex) >= R3_START_DAY_INDEX ? GOALS_R3 : GOALS;
  const n = list.length;
  const k = Math.floor(dayIndex) - GOAL_LAUNCH_DAY_INDEX;
  const block = Math.floor(k / n);
  const i = (((k + block) % n) + n) % n;
  return list[i] ?? { id: 'chain4', text: 'Make a 4-chain' };
};

/** What a finished run measured (client side). */
export type GoalStats = {
  score: number;
  maxChain: number;
  /** Resolutions that chained 3 or more steps (opponent-independent, unlike boulders smashed). */
  chains3: number;
  /** A column reached the danger zone (top two rows) at some point. */
  dangerHit: boolean;
  /** Best combo multiplier reached, in hundredths (130 = ×1.30). */
  bestCombo: number;
  /** Game ms with a column in the danger zone. */
  dangerMs: number;
  /** Resolutions that started with a combo (within the combo window of the last one). */
  combos: number;
};

export const goalMet = (goal: DailyGoal, s: GoalStats): boolean => {
  switch (goal.id) {
    case 'chain4':
      return s.maxChain >= 4;
    case 'twoChain3':
      return s.chains3 >= 2;
    case 'score600':
      return s.score >= 600;
    case 'safe':
      return !s.dangerHit;
    case 'combo130':
      return s.bestCombo >= 130;
    case 'chain3score800':
      return s.maxChain >= 3 && s.score >= 800;
    case 'score900':
      return s.score >= 900;
    case 'danger5s':
      return s.dangerMs < 5000;
    case 'combos2':
      return s.combos >= 2;
  }
};

/** Resolutions in a timeline that chained 3 or more steps. */
export const chains3Of = (tl: Timeline): number => tl.events.filter((e) => e.chain >= 3).length;

/**
 * Server re-check from a validated timeline. Only chain lengths and score are in the timeline;
 * returns null for goals it cannot measure (danger zone, combo).
 */
export const goalMetByTimeline = (goal: DailyGoal, tl: Timeline): boolean | null => {
  const maxChain = tl.events.reduce((m, e) => Math.max(m, e.chain), 0);
  if (goal.id === 'chain4') return maxChain >= 4;
  if (goal.id === 'twoChain3') return chains3Of(tl) >= 2;
  if (goal.id === 'score600') return tl.final.score >= 600;
  if (goal.id === 'chain3score800') return maxChain >= 3 && tl.final.score >= 800;
  if (goal.id === 'score900') return tl.final.score >= 900;
  return null;
};
