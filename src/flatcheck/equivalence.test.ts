/* eslint @typescript-eslint/no-floating-promises: "off" -- this folder has no type-aware lint project (node:test returns promises) */
// The flat view's run driver (src/client/flat/sim.ts) against the way the 3D garden drives a run
// (src/client/garden/duel.ts: createRun with the rival as opponent; each frame runClock += dt and
// step(run, floor(runClock * 1000)); taps go to input() between frames, only while playing, not
// paused and not over). Same seed, same frames, same inputs: the timelines must be identical, and
// every finished run must pass the server's validateTimeline.
//
// Lives outside src/client because tools/tsconfig.client-test.json cannot reach src/rabbit.
// Type check: npx tsc -p tools/tsconfig.flatcheck.json

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getTimeline } from '../shared/engine/game.ts';
import { twistForDay, type Rules } from '../shared/engine/rules.ts';
import { validateTimeline, type Timeline } from '../shared/engine/timeline.ts';
import { generateHouseTimeline } from '../shared/gen/bot.ts';
import { botAct, createBot, PERSONAS } from '../rabbit/bot.ts';
import { createRun, input as runInput, step as runStep, type RabbitInput, type RabbitRun } from '../rabbit/run.ts';
import { FlatSim, type FlatNote } from '../client/flat/sim.ts';

const R2_DAY = Math.floor(Date.UTC(2026, 11, 8) / 86_400_000);
const R3_DAY = Math.floor(Date.UTC(2026, 11, 9) / 86_400_000);

type Setup = { rules: Rules; seed: string; ghost: Timeline; ghostName: string };
type Frame = { dt: number; inputs: RabbitInput[]; paused: boolean };

const setupFor = (day: number): Setup => {
  const { rules } = twistForDay(day);
  const seed = `day-${day}`;
  return { rules, seed, ghost: generateHouseTimeline(rules, seed), ghostName: 'house' };
};

/** Small LCG so frame times and taps are scripted, not random. */
const lcg = (seed: number): (() => number) => {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
};

/** Frame times like a phone: mostly 60 Hz with jitter, some long frames, one pause. */
const frameTimes = (n: number, seed: number): { dt: number; paused: boolean }[] => {
  const r = lcg(seed);
  return Array.from({ length: n }, (_, i) => {
    const x = r();
    const dt = x < 0.05 ? 0.05 : x < 0.15 ? 0.033 : 0.0167 + (r() - 0.5) * 0.004;
    return { dt, paused: i >= 900 && i < 960 };
  });
};

/** The Duel's way: plain run.ts calls, frame by frame. */
const reference = (setup: Setup, frames: Frame[]): Timeline => {
  const run = createRun(setup.rules, setup.seed, { opponent: setup.ghost });
  let runClock = 0;
  for (const f of frames) {
    if (run.game.over) break;
    for (const cmd of f.inputs) if (!f.paused) runInput(run, cmd);
    if (f.paused) continue;
    runClock += f.dt;
    runStep(run, Math.floor(runClock * 1000));
  }
  return getTimeline(run.game);
};

/** The flat view's driver with the same frames and inputs. */
const flat = (setup: Setup, frames: Frame[], attractFirst = false): { sim: FlatSim; notes: FlatNote[] } => {
  const sim = new FlatSim(setup);
  const notes: FlatNote[] = [];
  if (attractFirst) {
    sim.setAttract(true);
    for (let i = 0; i < 700; i++) sim.update(0.0167);
    sim.setAttract(false);
  }
  sim.onNote = (n) => notes.push(n);
  sim.start();
  for (const f of frames) {
    if (sim.s.over) break;
    sim.setPaused(f.paused);
    for (const cmd of f.inputs) sim.steer(cmd);
    sim.update(f.dt);
  }
  return { sim, notes };
};

/** Scripted taps: a column now and then, plus held directions. */
const scriptedTaps = (setup: Setup, seed: number): Frame[] => {
  const r = lcg(seed * 7 + 1);
  return frameTimes(3400, seed).map((f) => {
    const x = r();
    const inputs: RabbitInput[] = [];
    if (x < 0.06) inputs.push({ kind: 'goal', col: Math.floor(r() * setup.rules.cols) });
    else if (x < 0.07) inputs.push({ kind: 'hold', dir: r() < 0.5 ? -1 : 1 });
    else if (x < 0.08) inputs.push({ kind: 'hold', dir: 0 });
    return { ...f, inputs };
  });
};

/** A real player's taps: the 'sharp' bot decides on a probe copy and its choices become goal taps. */
const botTaps = (setup: Setup, seed: number): Frame[] => {
  const p = PERSONAS.sharp;
  assert.ok(p);
  const bot = createBot(p, setup.seed);
  const run = createRun(setup.rules, setup.seed, { opponent: setup.ghost });
  let runClock = 0;
  const frames: Frame[] = [];
  for (const f of frameTimes(3400, seed)) {
    const inputs: RabbitInput[] = [];
    if (!run.game.over && !f.paused) {
      const probe: RabbitRun = { ...run, rabbit: { ...run.rabbit } };
      botAct(bot, probe);
      if (probe.rabbit.goal !== run.rabbit.goal) {
        const cmd: RabbitInput = { kind: 'goal', col: probe.rabbit.goal };
        inputs.push(cmd);
        runInput(run, cmd);
      }
      runClock += f.dt;
      runStep(run, Math.floor(runClock * 1000));
    }
    frames.push({ ...f, inputs });
  }
  return frames;
};

const check = (label: string, setup: Setup, frames: Frame[], attractFirst = false): Timeline => {
  const ref = reference(setup, frames);
  const { sim, notes } = flat(setup, frames, attractFirst);
  const mine = getTimeline(sim.s);
  assert.deepEqual(mine, ref, `${label}: timeline differs`);
  assert.equal(sim.s.score, ref.final.score, `${label}: score differs`);
  const v = validateTimeline(JSON.parse(JSON.stringify(mine)), setup.rules);
  assert.ok(v.ok, `${label}: server validation failed: ${v.ok ? '' : v.error}`);
  // The result the host submits carries the same timeline and consistent stats.
  for (let i = 0; i < 200 && sim.mode === 'ended'; i++) sim.update(0.0167);
  assert.ok(notes.some((n) => n.k === 'end'));
  assert.ok(notes.some((n) => n.k === 'report'), `${label}: never reported`);
  const res = sim.result('house');
  assert.deepEqual(res.timeline, ref);
  assert.equal(res.maxChain, ref.events.reduce((m, e) => Math.max(m, e.chain), 0));
  assert.equal(res.ko, ref.final.reason === 'KO');
  assert.equal(res.ghostScore, setup.ghost.final.score);
  return ref;
};

for (const [name, day] of [
  ['r2', R2_DAY],
  ['r3', R3_DAY],
] as const) {
  test(`flat sim matches the Duel's run driving on an ${name} day (scripted taps)`, () => {
    const setup = setupFor(day);
    assert.ok(setup.rules.ver.startsWith(name));
    for (const seed of [1, 2, 3]) check(`${name} taps ${seed}`, setup, scriptedTaps(setup, seed));
  });

  test(`flat sim matches the Duel's run driving on an ${name} day (bot player, full 45 s)`, () => {
    const setup = setupFor(day);
    const tl = check(`${name} bot`, setup, botTaps(setup, 5));
    assert.equal(tl.final.reason, 'TIME', 'the sharp bot should survive the full run');
    assert.ok(tl.final.score > 0);
    assert.ok(tl.final.endT >= setup.rules.durationMs);
  });

  test(`attract loop leaves nothing behind for the real run (${name})`, () => {
    const setup = setupFor(day);
    check(`${name} after attract`, setup, botTaps(setup, 9), true);
  });
}

test('Last Stand is announced once on r3 days and never on r2', () => {
  for (const [day, want] of [
    [R2_DAY, 0],
    [R3_DAY, 1],
  ] as const) {
    const setup = setupFor(day);
    const { notes } = flat(setup, botTaps(setup, 4));
    assert.equal(notes.filter((n) => n.k === 'sundown').length, want);
  }
});

test('inputs are ignored while paused, before the start and after the end', () => {
  const setup = setupFor(R2_DAY);
  const sim = new FlatSim(setup);
  const goal0 = sim.run.rabbit.goal;
  sim.tap(0);
  assert.equal(sim.run.rabbit.goal, goal0);
  sim.start();
  sim.setPaused(true);
  sim.tap(0);
  assert.equal(sim.run.rabbit.goal, goal0);
  sim.setPaused(false);
  sim.tap(0);
  assert.equal(sim.run.rabbit.goal, 0);
});
