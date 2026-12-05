// Ghost timeline: what a finished run records and what opponents face.

import { stepScore, type Rules } from './rules.ts';

export type EndReason = 'TIME' | 'KO';
export type TimelineEvent = { t: number; chain: number; scoreAfter: number };
export type TimelineFinal = { score: number; endT: number; reason: EndReason };
export type Timeline = { ver: string; events: TimelineEvent[]; final: TimelineFinal };

export type ValidationResult = { ok: true; timeline: Timeline } | { ok: false; error: string };

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Max score a single resolution of `chain` steps could gain (maxGemsPerStep each step, max combo). */
export const maxResolutionGain = (rules: Rules, chain: number): number => {
  let total = 0;
  for (let s = 1; s <= chain; s++) total += stepScore(rules, rules.maxGemsPerStep, s, rules.comboMaxStacks);
  return total;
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

  const events: TimelineEvent[] = [];
  let prevT = 0;
  let prevScore = 0;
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
    if (scoreAfter - prevScore > maxResolutionGain(rules, chain)) return fail('score gain too large');
    events.push({ t, chain, scoreAfter });
    prevT = t;
    prevScore = scoreAfter;
  }
  if (score !== prevScore) return fail('final score mismatch');
  return { ok: true, timeline: { ver: rules.ver, events, final: { score, endT, reason } } };
};
