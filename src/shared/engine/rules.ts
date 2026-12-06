// Tunable game rules. Daily twists are parameter overrides only.

export const RULES_VERSION = 'r2';

export type Rules = {
  /** Rules version string recorded into timelines (includes the twist id). */
  ver: string;
  cols: number;
  rows: number;
  colors: number;
  minMatch: number;
  chainStepMs: number;
  /** Multipliers for chain steps 1..n; beyond the table each step adds chainMultStep. */
  chainMult: number[];
  chainMultStep: number;
  comboWindowMs: number;
  comboMaxStacks: number;
  comboStep: number;
  riseIntervalMs: number;
  durationMs: number;
  startRows: number;
  attackMinChain: number;
  /** Stones per attack indexed by chain (clamped to the last entry). Index 0/1 unused. */
  attackStones: number[];
  attackBonus: number;
  attackCooldownMs: number;
  attackCountdownMs: number;
  /** No attack arrives before this game time; earlier ones are shifted to arrive exactly then. */
  attackGraceMs: number;
  /** Max validated chain length and max gems per chain step (anti-tamper bounds). */
  maxChain: number;
  maxGemsPerStep: number;
  endSlackMs: number;
};

export const DEFAULT_RULES: Rules = {
  ver: `${RULES_VERSION}-classic`,
  cols: 6,
  rows: 10,
  colors: 4,
  minMatch: 3,
  chainStepMs: 250,
  chainMult: [1, 1.8, 2.8, 4, 5.5],
  chainMultStep: 1.5,
  comboWindowMs: 2000,
  comboMaxStacks: 4,
  comboStep: 0.15,
  riseIntervalMs: 7000,
  durationMs: 45000,
  startRows: 3,
  attackMinChain: 2,
  attackStones: [0, 0, 2, 3, 4],
  attackBonus: 0,
  attackCooldownMs: 6000,
  attackCountdownMs: 3000,
  attackGraceMs: 8000,
  maxChain: 12,
  maxGemsPerStep: 60,
  endSlackMs: 500,
};

export const TWIST_IDS = ['classic', 'rush', 'calm', 'heavy', 'deepStart'] as const;
export type TwistId = (typeof TWIST_IDS)[number];

export const TWIST_OVERRIDES: Record<TwistId, Partial<Rules>> = {
  classic: {},
  rush: { riseIntervalMs: 6000 },
  calm: { colors: 3 },
  heavy: { attackBonus: 1 },
  deepStart: { startRows: 4 },
};

export const rulesForTwist = (id: TwistId): Rules => ({
  ...DEFAULT_RULES,
  ...TWIST_OVERRIDES[id],
  ver: `${RULES_VERSION}-${id}`,
});

/**
 * UTC day index of launch (Day #1, 2026-12-07). Must equal LAUNCH_DAY_INDEX in shared/social.ts
 * (asserted in engine.test.ts); kept here so the engine stays dependency-free.
 */
export const TWIST_LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / 86_400_000);

/** Twist rotation anchored so launch day is 'classic', then rush, calm, heavy, deepStart, repeat. */
export const twistForDay = (dayIndex: number): { id: TwistId; rules: Rules } => {
  const n = TWIST_IDS.length;
  const k = Math.floor(dayIndex) - TWIST_LAUNCH_DAY_INDEX;
  const id = TWIST_IDS[((k % n) + n) % n] ?? 'classic';
  return { id, rules: rulesForTwist(id) };
};

/** Chain multiplier in hundredths (integer) for a 1-based chain step. */
export const chainMultHundredths = (rules: Rules, step: number): number => {
  const table = rules.chainMult;
  const last = table[table.length - 1] ?? 1;
  const mult = step <= table.length ? (table[step - 1] ?? last) : last + rules.chainMultStep * (step - table.length);
  return Math.round(mult * 100);
};

export const comboMultHundredths = (rules: Rules, stacks: number): number =>
  100 + Math.round(rules.comboStep * 100) * stacks;

/** Integer score for one chain step. Pure integer math -> identical on every JS engine. */
export const stepScore = (rules: Rules, popped: number, step: number, stacks: number): number =>
  Math.round((popped * 10 * chainMultHundredths(rules, step) * comboMultHundredths(rules, stacks)) / 10000);

export const attackStonesFor = (rules: Rules, chain: number): number => {
  const t = rules.attackStones;
  const base = t[Math.min(chain, t.length - 1)] ?? 0;
  return base > 0 ? base + rules.attackBonus : 0;
};
