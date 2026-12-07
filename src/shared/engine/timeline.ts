// Ghost timeline: what a finished run records and what opponents face.

import { inLastStand, lastStandGain, stepScore, type Rules } from './rules.ts';

export type EndReason = 'TIME' | 'KO';
export type TimelineEvent = { t: number; chain: number; scoreAfter: number };
export type TimelineFinal = { score: number; endT: number; reason: EndReason };
export type Timeline = { ver: string; events: TimelineEvent[]; final: TimelineFinal };

export type ValidationResult = { ok: true; timeline: Timeline } | { ok: false; error: string };

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * Max score a single resolution of `chain` steps ending at `t` could gain (maxGemsPerStep each step,
 * max combo). Its steps pop at or before t, so only a resolution ending inside the Last Stand window
 * (r3) can carry the Last Stand multiplier. Omitting t assumes the worst case (end of game).
 */
export const maxResolutionGain = (rules: Rules, chain: number, t = rules.durationMs): number => {
  const boosted = inLastStand(rules, t);
  let total = 0;
  for (let s = 1; s <= chain; s++) {
    const g = stepScore(rules, rules.maxGemsPerStep, s, rules.comboMaxStacks);
    total += boosted ? lastStandGain(rules, g) : g;
  }
  return total;
};

/**
 * Engine timing (game.ts): a resolution's step k pops at startT + (k-1)*chainStepMs and its
 * resolveEnd (the timeline event) is recorded one tick later, at startT + chain*chainStepMs.
 * The next resolution can only start at/after that end, so consecutive events are at least
 * chain*chainStepMs apart. Only a resolution cut short by the clock (event at endT) can end
 * early, but never before its last pop: (chain-1)*chainStepMs.
 */
const minGapMs = (rules: Rules, chain: number, t: number, endT: number): number =>
  (t === endT ? chain - 1 : chain) * rules.chainStepMs;

/** Every event but a clock-truncated last one spans >= 1 chain step, so at most this many fit. */
export const maxEvents = (rules: Rules): number =>
  Math.floor((rules.durationMs + rules.endSlackMs) / rules.chainStepMs) + 1;

/**
 * Absolute score ceiling: each chain step (at most maxEvents of them over the game, by the
 * spacing above) can gain at most one max-size pop at the deepest chain multiplier and full
 * combo. Loose by design (defense in depth over the per-event checks); real scores are far lower.
 */
export const maxScore = (rules: Rules): number => {
  const step = stepScore(rules, rules.maxGemsPerStep, rules.maxChain, rules.comboMaxStacks);
  // r3: any step may pop during the Last Stand, so the ceiling takes its multiplier too.
  return maxEvents(rules) * (inLastStand(rules, rules.durationMs) ? lastStandGain(rules, step) : step);
};

/** Structural + plausibility check for an untrusted timeline (e.g. parsed JSON from a client). */
export const validateTimeline = (input: unknown, rules: Rules): ValidationResult => {
  const fail = (error: string): ValidationResult => ({ ok: false, error });
  if (typeof input !== 'object' || input === null) return fail('not an object');
  if (!('ver' in input) || input.ver !== rules.ver) return fail('version mismatch');
  if (!('events' in input) || !Array.isArray(input.events)) return fail('events missing');
  if (!('final' in input) || typeof input.final !== 'object' || input.final === null) return fail('final missing');
  const f = input.final;
  if (!('score' in f) || !('endT' in f) || !('reason' in f)) return fail('final malformed');
  const { score, endT, reason } = f;
  if (!isInt(score) || !isInt(endT) || score < 0 || endT < 0) return fail('final malformed');
  if (reason !== 'TIME' && reason !== 'KO') return fail('bad reason');
  if (endT > rules.durationMs + rules.endSlackMs) return fail('endT too late');
  if (input.events.length > maxEvents(rules)) return fail('too many events');
  if (score > maxScore(rules)) return fail('score above ceiling');

  const events: TimelineEvent[] = [];
  let prevT = 0;
  let prevScore = 0;
  // Reported after the structural/score checks so their errors keep precedence.
  let tooClose = false;
  for (const e of input.events) {
    if (typeof e !== 'object' || e === null || !('t' in e) || !('chain' in e) || !('scoreAfter' in e)) {
      return fail('event malformed');
    }
    const { t, chain, scoreAfter } = e;
    if (!isInt(t) || !isInt(chain) || !isInt(scoreAfter)) return fail('event malformed');
    if (t < prevT) return fail('times not monotonic');
    if (t > endT) return fail('event after end');
    if (chain < 1 || chain > rules.maxChain) return fail('chain out of range');
    if (scoreAfter < prevScore) return fail('score not monotonic');
    if (scoreAfter - prevScore > maxResolutionGain(rules, chain, t)) return fail('score gain too large');
    if (t - prevT < minGapMs(rules, chain, t, endT)) tooClose = true;
    events.push({ t, chain, scoreAfter });
    prevT = t;
    prevScore = scoreAfter;
  }
  if (score !== prevScore) return fail('final score mismatch');
  if (tooClose) return fail('events too close');
  return { ok: true, timeline: { ver: rules.ver, events, final: { score, endT, reason } } };
};
