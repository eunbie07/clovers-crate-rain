import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulesForTwist } from '../../shared/engine/rules.ts';
import { maxResolutionGain, type Timeline } from '../../shared/engine/timeline.ts';
import { generateHouseTimeline } from '../../shared/gen/bot.ts';
import {
  MAX_EVENTS,
  checkSubmission,
  dayIndexOf,
  dayString,
  decideThrone,
  encodeRun,
  encodeThrone,
  parseLogEntry,
  parseRun,
  parseThrone,
  playsLeftFrom,
  rankFrom,
} from './throne.ts';

const rules = rulesForTwist('classic');
const house = generateHouseTimeline(rules, 'day-1');
const START = 1_000_000;
const AFTER = START + 50_000;

const tl = (events: Timeline['events'], final: Partial<Timeline['final']> = {}): Timeline => ({
  ver: rules.ver,
  events,
  final: { score: events.at(-1)?.scoreAfter ?? 0, endT: rules.durationMs, reason: 'TIME', ...final },
});

void test('day helpers use UTC dates', () => {
  const idx = dayIndexOf(Date.UTC(2026, 11, 7, 23, 59));
  assert.equal(dayString(idx), '2026-12-07');
  assert.equal(dayString(dayIndexOf(Date.UTC(2026, 11, 8, 0, 0))), '2026-12-08');
});

void test('checkSubmission accepts the house ghost timeline', () => {
  const r = checkSubmission(house, rules, START, AFTER);
  assert.equal(r.ok, true);
});

void test('checkSubmission rejects malformed / forged timelines', () => {
  const cases: [unknown, string][] = [
    [null, 'not an object'],
    [{ ...house, ver: 'r1-rush' }, 'version mismatch'],
    [tl([{ t: 100, chain: 13, scoreAfter: 10 }]), 'chain out of range'],
    [tl([{ t: 100, chain: 1, scoreAfter: maxResolutionGain(rules, 1) + 1 }]), 'score gain too large'],
    [tl([{ t: 100, chain: 1, scoreAfter: 30 }, { t: 200, chain: 1, scoreAfter: 20 }]), 'score not monotonic'],
    [tl([{ t: 300, chain: 1, scoreAfter: 30 }, { t: 200, chain: 1, scoreAfter: 60 }]), 'times not monotonic'],
    [tl([], { endT: rules.durationMs + 10_000 }), 'endT too late'],
    [tl([], { endT: 10_000 }), 'ended early'],
  ];
  for (const [input, error] of cases) {
    const r = checkSubmission(input, rules, START, AFTER);
    assert.deepEqual(r, { ok: false, error }, error);
  }
});

void test('checkSubmission caps event count', () => {
  const events = Array.from({ length: MAX_EVENTS + 1 }, (_, i) => ({ t: i, chain: 1, scoreAfter: i * 10 }));
  assert.deepEqual(checkSubmission(tl(events), rules, START, AFTER), { ok: false, error: 'too many events' });
});

void test('checkSubmission enforces a loose wall-clock lower bound', () => {
  assert.deepEqual(checkSubmission(house, rules, START, START + 5_000), { ok: false, error: 'too fast' });
  assert.equal(checkSubmission(house, rules, START, START + 21_000).ok, true);
  assert.deepEqual(checkSubmission(house, rules, START, START - 1), { ok: false, error: 'clock skew' });
  // A short KO game only needs proportionally less wall time.
  const ko = tl([{ t: 1000, chain: 1, scoreAfter: 30 }], { endT: 14_000, reason: 'KO' });
  assert.equal(checkSubmission(ko, rules, START, START + 7_000).ok, true);
});

void test('decideThrone: strictly higher, non-KO score takes the throne', () => {
  assert.equal(decideThrone(501, false, 500), 'take');
  assert.equal(decideThrone(500, false, 500), 'hold');
  assert.equal(decideThrone(400, false, 500), 'hold');
  assert.equal(decideThrone(9999, true, 500), 'hold');
});

void test('run and throne records round-trip; corrupt records parse to null', () => {
  const run = { user: 'alice', dayIndex: 20_000, opponentVer: 2, opponentScore: 700, startedAt: START };
  assert.deepEqual(parseRun(encodeRun(run)), { ...run, submitted: false });
  assert.equal(parseRun({ ...encodeRun(run), submitted: '1' })?.submitted, true);
  assert.equal(parseRun({}), null);
  assert.equal(parseRun({ ...encodeRun(run), startedAt: 'x' }), null);

  const throne = { user: 'bob', score: house.final.score, ver: 3, timeline: house, at: START };
  assert.deepEqual(parseThrone(encodeThrone(throne), rules), throne);
  assert.equal(parseThrone({ ...encodeThrone(throne), timeline: '{bad' }, rules), null);
  assert.equal(parseThrone(encodeThrone(throne), rulesForTwist('rush')), null);
});

void test('parseLogEntry guards JSON', () => {
  const e = { user: 'a', prev: 'House Champion', score: 10, ver: 1, at: 5 };
  assert.deepEqual(parseLogEntry(JSON.stringify(e)), e);
  assert.equal(parseLogEntry('nope'), null);
  assert.equal(parseLogEntry(JSON.stringify({ ...e, score: '10' })), null);
});

void test('plays and rank helpers', () => {
  assert.equal(playsLeftFrom(0, 3), 3);
  assert.equal(playsLeftFrom(5, 3), 0);
  assert.equal(rankFrom(undefined, 4), null);
  assert.equal(rankFrom(3, 4), 1);
  assert.equal(rankFrom(0, 4), 4);
});
