import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RunDriver, CHECKPOINTS, END_DELAY_MS, shortName, type Callout, type RunResult } from './run.ts';
import { advance, applyInput, createGame, getTimeline } from '../shared/engine/game.ts';
import { twistForDay } from '../shared/engine/rules.ts';
import { validateTimeline } from '../shared/engine/timeline.ts';
import { generateHouseTimeline } from '../shared/gen/bot.ts';

const DEMO_DAY = Math.floor(Date.UTC(2026, 11, 7) / 86_400_000);
const setupFor = (day: number, ghostName = 'Old Garran') => {
  const { rules } = twistForDay(day);
  const seed = `day-${day}`;
  return { rules, seed, ghost: generateHouseTimeline(rules, seed), ghostName };
};

type Tap = { t: number; col: number };

/** Drives a RunDriver with a fake clock: a frame every `frame` ms, taps delivered at their exact time. */
const play = (setup: ReturnType<typeof setupFor>, taps: Tap[], frame = 16, pauses: { at: number; ms: number }[] = []) => {
  let wall = 1000;
  const d = new RunDriver(setup, () => wall);
  d.start();
  const callouts: Callout[] = [];
  let done: RunResult | null = null;
  let i = 0;
  let p = 0;
  for (let guard = 0; guard < 100_000 && !done; guard++) {
    const t = d.now();
    const pause = pauses[p];
    if (pause && t >= pause.at) {
      assert.equal(d.pause(), true);
      wall += pause.ms;
      d.resume();
      p++;
    }
    while (i < taps.length && (taps[i]?.t ?? Infinity) <= d.now()) {
      const tap = taps[i++];
      if (!tap) break;
      // Land the tap at its exact game time (like a frame boundary at that ms).
      wall += tap.t - d.now();
      d.input(tap.col);
    }
    const out = d.tick();
    callouts.push(...out.callouts);
    done = out.done;
    const next = taps[i];
    wall += next ? Math.max(0, Math.min(frame, next.t - d.now())) || frame : frame;
  }
  assert.ok(done, 'run finished');
  return { d, done, callouts };
};

/** The same taps straight through the engine (what tools/demo-solver.ts does). */
const direct = (setup: ReturnType<typeof setupFor>, taps: Tap[]) => {
  const s = createGame(setup.rules, setup.seed, { opponent: setup.ghost });
  for (const tap of taps) applyInput(s, tap.col, tap.t);
  advance(s, setup.rules.durationMs);
  return getTimeline(s);
};

void test('demo plan through RunDriver gives the same timeline as the engine (2123 on 2026-12-07)', () => {
  const plan = JSON.parse(readFileSync(new URL('../../docs/submission/demo-plan.json', import.meta.url), 'utf8')) as Tap[];
  const setup = setupFor(DEMO_DAY);
  const { done } = play(setup, plan);
  const ref = direct(setup, plan);
  assert.deepEqual(done.timeline, ref);
  assert.equal(done.score, 2123);
  assert.equal(done.win, done.score > setup.ghost.final.score);
  const v = validateTimeline(JSON.parse(JSON.stringify(done.timeline)), setup.rules);
  assert.equal(v.ok, true);
});

void test('frame cadence does not change the run (timeline belongs to the engine)', () => {
  const setup = setupFor(DEMO_DAY + 3);
  const taps: Tap[] = Array.from({ length: 60 }, (_, k) => ({ t: 500 + k * 700, col: (k * 7 + 3) % 6 }));
  const a = play(setup, taps, 7).done;
  const b = play(setup, taps, 33).done;
  assert.deepEqual(a.timeline, b.timeline);
  assert.deepEqual(a.timeline, direct(setup, taps));
  assert.equal(a.maxChain, b.maxChain);
  assert.equal(a.stonesBlocked, b.stonesBlocked);
});

void test('paused wall time never counts as game time', () => {
  const setup = setupFor(DEMO_DAY + 2);
  const taps: Tap[] = Array.from({ length: 40 }, (_, k) => ({ t: 800 + k * 900, col: (k * 5 + 1) % 6 }));
  const a = play(setup, taps).done;
  const b = play(setup, taps, 16, [{ at: 5000, ms: 60_000 }, { at: 20_000, ms: 3_000 }]).done;
  assert.deepEqual(a.timeline, b.timeline);
});

void test('callouts: checkpoints at 15 s / 30 s, lead changes, ghost chains, Last Stand on r3 days', () => {
  const day = DEMO_DAY + 2; // r3 rules (Dec 9)
  const setup = setupFor(day, 'u/a_really_long_name_20');
  assert.ok((setup.rules.lastStandMs ?? 0) > 0, 'r3 day has a Last Stand');
  const plan = JSON.parse(readFileSync(new URL('../../docs/submission/demo-plan.json', import.meta.url), 'utf8')) as Tap[];
  const { callouts } = play(setup, plan);
  const cps = callouts.filter((c) => c.kind === 'checkpoint');
  assert.equal(cps.length, CHECKPOINTS.length);
  for (const c of cps) assert.match(c.text, /(vs|with) u\/a_really_…$/);
  assert.equal(callouts.filter((c) => c.kind === 'lastStand').length, 1);
  assert.ok(callouts.some((c) => c.kind === 'heartbeat'));
  assert.ok(callouts.some((c) => c.kind === 'ghostChain'));
  assert.ok(callouts.some((c) => c.kind === 'incoming'));
  assert.ok(callouts.filter((c) => c.kind === 'time' || c.kind === 'ko').length === 1);
});

void test('done arrives END_DELAY_MS after the engine ends, once', () => {
  let wall = 0;
  const setup = setupFor(DEMO_DAY);
  const d = new RunDriver(setup, () => wall);
  d.start();
  wall = setup.rules.durationMs;
  const end = d.tick();
  assert.equal(end.done, null);
  assert.ok(d.s.over);
  const delay = END_DELAY_MS[d.s.endReason ?? 'TIME'];
  wall += delay - 1;
  assert.equal(d.tick().done, null);
  wall += 1;
  assert.ok(d.tick().done);
  assert.equal(d.mode, 'ended');
  assert.equal(d.tick().done, null);
  assert.deepEqual(d.input(0), []);
});

void test('input guards: idle, paused, bad column', () => {
  let wall = 0;
  const d = new RunDriver(setupFor(DEMO_DAY), () => wall);
  assert.deepEqual(d.input(0), []);
  d.start();
  wall = 500;
  assert.deepEqual(d.input(-1), []);
  assert.deepEqual(d.input(99), []);
  assert.equal(d.pause(), true);
  assert.deepEqual(d.input(0), []);
  d.resume();
  assert.ok(d.input(0).length > 0);
});

void test('hud snapshot basics', () => {
  const wall = 0;
  const d = new RunDriver(setupFor(DEMO_DAY), () => wall);
  d.start();
  const h = d.hud(0);
  assert.equal(h.timer, (d.s.rules.durationMs / 1000).toFixed(1));
  assert.equal(h.queue.length, 3);
  assert.equal(h.danger.length, d.s.rules.cols);
  assert.equal(h.tug, 0.5);
  assert.equal(shortName('u/abcdefghijklmnopqrst'), 'u/abcdefghi…');
});
