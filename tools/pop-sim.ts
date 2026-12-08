// Pop frequency per 45 s Rabbit Run, per twist: a bot persona (src/rabbit/bot.ts) and the naive first-time
// player (src/rabbit/naive.ts), both against the day's house ghost (Bramble).
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/pop-sim.ts [seeds=40] [personas=average,naive]
// Env: RULES_VER=r2|r3 (default r3), RULES_OVERRIDE='{"colors":4,"beatMs":1680}', TUN_OVERRIDE='{"fallMs":600}' and
// NAIVE_OVERRIDE='{"thinkMs":600}' for tuning only (r3 rules carry the beat, so set it in RULES_OVERRIDE).
// Players: a bot persona name (sharp, average, novice...), 'naive', 'quick' (the naive model with fast hands),
// 'naivebonk' (naive, but never sidesteps before 5 s: a forced early bonk), and two mindless baselines: 'random'
// (hops to a random column every 0.9 s) and 'dodge' (stands in column 2 or 3, steps to the other one when a
// crate locks on him; never aims). ebonk = share of runs bonked in the first 5 s.
//
// pops = resolutions (one per match, a chain counts once); cleared = crates popped; gap = longest stretch with no
// pop, counting from the start and up to the end of the run (gaps6 = how many such stretches pass 6 s);
// win = no KO and score above the house ghost.

import { getTimeline } from '../src/shared/engine/game.ts';
import { RULES_VERSION, RULES_VERSION_R3, TWIST_IDS, rulesForTwist, type Rules } from '../src/shared/engine/rules.ts';
import { generateHouseTimeline } from '../src/shared/gen/bot.ts';
import { PERSONAS, botAct, createBot } from '../src/rabbit/bot.ts';
import { NAIVE_TUNING, createNaive, naiveAct } from '../src/rabbit/naive.ts';
import { createRng } from '../src/shared/gen/rng.ts';
import { RABBIT_TUNING, TICK_MS, createRun, input, rabbitCol, step, type RabbitTuning } from '../src/rabbit/run.ts';

const N = Number(process.argv[2] ?? 40);
const WHO = (process.argv[3] ?? 'average,naive').split(',');
const VER = process.env.RULES_VER === RULES_VERSION ? RULES_VERSION : RULES_VERSION_R3;
const OVERRIDE = JSON.parse(process.env.RULES_OVERRIDE ?? '{}') as Partial<Rules>;
const NAIVE = { ...NAIVE_TUNING, ...(JSON.parse(process.env.NAIVE_OVERRIDE ?? '{}') as Partial<typeof NAIVE_TUNING>) };
const QUICK = { thinkMs: 400, jitterMs: 100, reactMs: 300 };
const TUN: RabbitTuning = { ...RABBIT_TUNING, ...(JSON.parse(process.env.TUN_OVERRIDE ?? '{}') as Partial<RabbitTuning>) };

type Stat = { drops: number; pops: number; cleared: number; chain: number; chains2: number; first: number; gap: number; gaps6: number; score: number; win: number; ko: number; bonks: number; ebonk: number };

const playOne = (rules: Rules, seed: string, who: string, house: ReturnType<typeof generateHouseTimeline>): Stat => {
  const run = createRun(rules, seed, { opponent: house }, TUN);
  const persona = PERSONAS[who];
  const bot = persona ? createBot(persona, seed) : null;
  const naive = persona || who === 'random' || who === 'dodge' ? null : createNaive(seed, who === 'quick' ? QUICK : NAIVE);
  const rng = createRng(seed, `pop-sim:${who}`);
  let nextHop = 0;
  let ebonk = 0;
  const popTimes: number[] = [];
  let cleared = 0;
  let maxChain = 0;
  let chains2 = 0;
  while (!run.game.over) {
    if (bot) botAct(bot, run);
    if (naive) {
      naive.tun = who === 'naivebonk' && run.t < 5000 ? { ...NAIVE, reactMs: 1e9 } : who === 'quick' ? QUICK : NAIVE;
      naiveAct(naive, run);
    }
    if (who === 'random' && run.t >= nextHop) {
      nextHop = run.t + 900;
      input(run, { kind: 'goal', col: rng.int(rules.cols) });
    }
    if (who === 'dodge' && run.crest.falling && run.crest.col === rabbitCol(run)) {
      input(run, { kind: 'goal', col: rabbitCol(run) === 2 ? 3 : 2 });
    }
    for (const e of step(run, run.t + TICK_MS)) {
      if (e.type === 'bonk' && e.t < 5000) ebonk = 1;
      if (e.type !== 'engine') continue;
      if (e.e.type === 'pop') {
        cleared += e.e.cells.length;
        if (e.e.step === 1) popTimes.push(e.e.t);
      } else if (e.e.type === 'resolveEnd') {
        maxChain = Math.max(maxChain, e.e.chain);
        if (e.e.chain >= 2) chains2++;
      }
    }
  }
  const tl = getTimeline(run.game);
  const end = tl.final.endT;
  let gap = 0;
  let gaps6 = 0;
  let prev = 0;
  for (const t of [...popTimes, end]) {
    gap = Math.max(gap, t - prev);
    if (t - prev > 6000) gaps6++;
    prev = t;
  }
  const ko = tl.final.reason === 'KO';
  return {
    drops: run.stats.drops,
    pops: popTimes.length,
    cleared,
    chain: maxChain,
    chains2,
    first: popTimes[0] ?? end,
    gap,
    gaps6,
    score: tl.final.score,
    win: !ko && tl.final.score > house.final.score ? 1 : 0,
    ko: ko ? 1 : 0,
    bonks: run.stats.bonks,
    ebonk,
  };
};

const f1 = (v: number): string => v.toFixed(1).padStart(6);
console.log(`rules ${VER} ${JSON.stringify(OVERRIDE)} tuning ${JSON.stringify(process.env.TUN_OVERRIDE ?? '{}')} seeds ${N}`);
console.log('twist      who      drops   pops cleared  chain maxch ch2+  first(s) gap(s) gapP90 gaps6  score  house  win%  ko%  bonks ebonk');
const all: Record<string, Stat[]> = {};
for (const id of TWIST_IDS) {
  const rules = { ...rulesForTwist(id, VER), ...OVERRIDE };
  const houses = Array.from({ length: N }, (_, i) => generateHouseTimeline(rules, `pop-${i}`));
  const houseAvg = houses.reduce((a, h) => a + h.final.score, 0) / N;
  for (const who of WHO) {
    const stats = houses.map((h, i) => playOne(rules, `pop-${i}`, who, h));
    (all[who] ??= []).push(...stats);
    const avg = (k: keyof Stat): number => stats.reduce((a, s) => a + s[k], 0) / N;
    const gaps = stats.map((s) => s.gap).sort((a, b) => a - b);
    const p90 = gaps[Math.floor(0.9 * (N - 1))] ?? 0;
    const maxch = Math.max(...stats.map((s) => s.chain));
    console.log(
      `${id.padEnd(10)} ${who.padEnd(7)}${f1(avg('drops'))}${f1(avg('pops'))}${f1(avg('cleared'))}${f1(avg('chain'))}${String(maxch).padStart(6)}${f1(avg('chains2'))}` +
        `${f1(avg('first') / 1000)}  ${f1(avg('gap') / 1000)}${f1(p90 / 1000)}${f1(avg('gaps6'))}${String(Math.round(avg('score'))).padStart(7)}${String(Math.round(houseAvg)).padStart(7)}` +
        `${f1(avg('win') * 100)}${f1(avg('ko') * 100)}${f1(avg('bonks'))}${f1(avg('ebonk') * 100)}`,
    );
  }
}

console.log('all twists: who      score  pops  ko%  bonks  ebonk%  score(ebonk runs) score(clean runs)');
const by = (st: Stat[], e: number): string => {
  const sel = st.filter((x) => x.ebonk === e);
  return sel.length ? `${Math.round(sel.reduce((a, x) => a + x.score, 0) / sel.length)} (n=${sel.length})` : '- (n=0)';
};
for (const [who, st] of Object.entries(all)) {
  const m = (k: keyof Stat): number => st.reduce((a, x) => a + x[k], 0) / st.length;
  console.log(`           ${who.padEnd(9)}${String(Math.round(m('score'))).padStart(5)}${f1(m('pops'))}${f1(m('ko') * 100)}${f1(m('bonks'))}${f1(m('ebonk') * 100)}  ${by(st, 1)} ${by(st, 0)}`);
}
