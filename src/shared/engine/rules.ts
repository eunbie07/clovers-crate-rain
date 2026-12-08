// Tunable game rules. Daily twists are parameter overrides only.

export const RULES_VERSION = 'r2';
/** Rules version for days from R3_START_DAY_INDEX on (Last Stand + one smash per chain step). */
export const RULES_VERSION_R3 = 'r3';
export type RulesVersion = typeof RULES_VERSION | typeof RULES_VERSION_R3;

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
  /**
   * r3 only (absent on r2 rules, which keeps them unchanged). Last Stand: every chain step that pops
   * at t >= durationMs - lastStandMs scores lastStandMultHundredths / 100 times as much.
   */
  lastStandMs?: number;
  lastStandMultHundredths?: number;
  /** r3 only: each chain step smashes `step` incoming boulders (1, then 2, ...) instead of one per popped crest. */
  smashPerStep?: boolean;
  /**
   * r3 only: crate beat of the Rabbit Run layer (landing to landing, ms, Sundown included). Absent on r2,
   * which keeps the layer's own RABBIT_TUNING beat. The server never simulates the beat (validation is
   * timeline plausibility), but it lives here so a day's rules are one versioned value everywhere.
   */
  beatMs?: number;
  /** r3 only: the house ghost replays (other seeded streams) while it scores below this. */
  houseMinScore?: number;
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

/**
 * What r3 changes on top of DEFAULT_RULES (twist overrides still apply after these). Volleys are
 * lighter because a plain match now smashes only one boulder (tuned with tools/house-bot-eval.ts).
 * Three crate kinds and a slower crate beat make pops come about twice as often for a slow, greedy
 * first-time player (tuned with tools/pop-sim.ts against src/rabbit/naive.ts). Steeper chain
 * multipliers keep chain building worth more than popping whatever is there, and the house ghost's
 * score floor keeps lucky mindless runs (random hops) from beating it.
 */
export const R3_OVERRIDES: Partial<Rules> = {
  colors: 3,
  beatMs: 2000,
  chainMult: [1, 2.5, 4, 5.5, 7],
  houseMinScore: 700,
  lastStandMs: 10000,
  lastStandMultHundredths: 150,
  smashPerStep: true,
  attackStones: [0, 0, 1, 2, 4],
};

/**
 * r3 twist overrides, applied after TWIST_OVERRIDES. Three kinds is the r3 base, so 'calm' (the id
 * stays for stored keys) becomes Lazy Mole Day: the soil rises every 9 s instead of every 7.
 */
export const R3_TWIST_OVERRIDES: Partial<Record<TwistId, Partial<Rules>>> = {
  calm: { riseIntervalMs: 9000 },
};

/** Rules for a twist under a rules version. Prefer twistForDay(dayIndex): it picks the version for the day. */
export const rulesForTwist = (id: TwistId, version: RulesVersion = RULES_VERSION): Rules => ({
  ...DEFAULT_RULES,
  ...(version === RULES_VERSION_R3 ? R3_OVERRIDES : {}),
  ...TWIST_OVERRIDES[id],
  ...(version === RULES_VERSION_R3 ? R3_TWIST_OVERRIDES[id] : {}),
  ver: `${version}-${id}`,
});

/**
 * UTC day index of the rules anchor (2026-12-07; players see 2026-12-08 as Day 1, see dayNumber in
 * shared/social.ts). Must equal LAUNCH_DAY_INDEX in shared/social.ts
 * (asserted in engine.test.ts); kept here so the engine stays dependency-free.
 */
export const TWIST_LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / 86_400_000);

/**
 * First UTC day on r3 rules (2026-12-09, displayed as Day 2). The two days before it (2026-12-07, the
 * anchor, and 2026-12-08, displayed as Day 1; dayNumber clamps the anchor to 1 too) stay on r2 forever.
 */
export const R3_START_DAY_INDEX = TWIST_LAUNCH_DAY_INDEX + 2;

export const rulesVersionForDay = (dayIndex: number): RulesVersion =>
  Math.floor(dayIndex) >= R3_START_DAY_INDEX ? RULES_VERSION_R3 : RULES_VERSION;

/**
 * Twist rotation anchored so launch day is 'classic', then rush, calm, heavy, deepStart, repeat.
 * Single source of truth for a day's rules (client sim, server validation, house ghost, tools).
 */
export const twistForDay = (dayIndex: number): { id: TwistId; rules: Rules } => {
  const n = TWIST_IDS.length;
  const k = Math.floor(dayIndex) - TWIST_LAUNCH_DAY_INDEX;
  const id = TWIST_IDS[((k % n) + n) % n] ?? 'classic';
  return { id, rules: rulesForTwist(id, rulesVersionForDay(dayIndex)) };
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

/** True when a chain step popping at game time t is in the Last Stand window (never on r2 rules). */
export const inLastStand = (rules: Rules, t: number): boolean =>
  (rules.lastStandMs ?? 0) > 0 && t >= rules.durationMs - (rules.lastStandMs ?? 0);

/** Applies the Last Stand multiplier to an integer step score (integer result). */
export const lastStandGain = (rules: Rules, gained: number): number =>
  Math.round((gained * (rules.lastStandMultHundredths ?? 100)) / 100);

export const attackStonesFor = (rules: Rules, chain: number): number => {
  const t = rules.attackStones;
  const base = t[Math.min(chain, t.length - 1)] ?? 0;
  return base > 0 ? base + rules.attackBonus : 0;
};
