// Daily goal completion per player model (src/shared/goal.ts), one 45 s Rabbit Run per seed and twist, against
// the day's house ghost. Prints the share of runs that meet each candidate threshold.
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/goal-sim.ts [seeds=40] [players=naive,novice,average]
// Env: RULES_VER=r2|r3 (default r3). Danger is measured as in gardenview.ts (tallest column in the top two rows).

import { getTimeline } from '../src/shared/engine/game.ts';
import { RULES_VERSION, RULES_VERSION_R3, TWIST_IDS, comboMultHundredths, rulesForTwist } from '../src/shared/engine/rules.ts';
import { maxHeight } from '../src/shared/engine/board.ts';
import { generateHouseTimeline } from '../src/shared/gen/bot.ts';
import { PERSONAS, botAct, createBot } from '../src/rabbit/bot.ts';
import { NAIVE_TUNING, createNaive, naiveAct } from '../src/rabbit/naive.ts';
import { TICK_MS, createRun, step } from '../src/rabbit/run.ts';

const N = Number(process.argv[2] ?? 40);
const WHO = (process.argv[3] ?? 'naive,novice,average').split(',');
const VER = process.env.RULES_VER === RULES_VERSION ? RULES_VERSION : RULES_VERSION_R3;

type Stat = { score: number; maxChain: number; chains3: number; bestCombo: number; dangerMs: number; top: boolean; combos: number };

const playOne = (who: string, seed: string, rules: ReturnType<typeof rulesForTwist>): Stat => {
  const house = generateHouseTimeline(rules, seed);
  const run = createRun(rules, seed, { opponent: house });
  const persona = PERSONAS[who];
  const bot = persona ? createBot(persona, seed) : null;
  const naive = persona ? null : createNaive(seed, NAIVE_TUNING);
  let bestCombo = 100;
  let dangerMs = 0;
  let top = false;
  let combos = 0;
  while (!run.game.over) {
    if (bot) botAct(bot, run);
    if (naive) naiveAct(naive, run);
    for (const e of step(run, run.t + TICK_MS)) {
      if (e.type === 'engine' && e.e.type === 'pop') bestCombo = Math.max(bestCombo, comboMultHundredths(rules, e.e.comboStacks));
      if (e.type === 'engine' && e.e.type === 'resolveEnd' && e.e.comboStacks > 0) combos++;
    }
    const h = maxHeight(run.game.board);
    if (!run.game.over && h >= rules.rows - 2) dangerMs += TICK_MS;
    if (!run.game.over && h >= rules.rows - 1) top = true;
  }
  const tl = getTimeline(run.game);
  return {
    score: tl.final.score,
    maxChain: tl.events.reduce((m, e) => Math.max(m, e.chain), 0),
    chains3: tl.events.filter((e) => e.chain >= 3).length,
    bestCombo,
    dangerMs,
    top,
    combos,
  };
};

const CANDIDATES: [string, (s: Stat) => boolean][] = [
  ['chain4', (s) => s.maxChain >= 4],
  ['chain3', (s) => s.maxChain >= 3],
  ['twoChain3', (s) => s.chains3 >= 2],
  ['score600', (s) => s.score >= 600],
  ['score800', (s) => s.score >= 800],
  ['score900', (s) => s.score >= 900],
  ['chain3 + 800', (s) => s.maxChain >= 3 && s.score >= 800],
  ['chain3 + 1000', (s) => s.maxChain >= 3 && s.score >= 1000],
  ['score1000', (s) => s.score >= 1000],
  ['score1200', (s) => s.score >= 1200],
  ['safe (never danger)', (s) => s.dangerMs === 0],
  ['danger < 2s', (s) => s.dangerMs < 2000],
  ['danger < 4s', (s) => s.dangerMs < 4000],
  ['danger < 3s', (s) => s.dangerMs < 3000],
  ['danger < 5s', (s) => s.dangerMs < 5000],
  ['danger < 6s', (s) => s.dangerMs < 6000],
  ['never top row', (s) => !s.top],
  ['combo115', (s) => s.bestCombo >= 115],
  ['2 combos', (s) => s.combos >= 2],
  ['3 combos', (s) => s.combos >= 3],
  ['4 combos', (s) => s.combos >= 4],
  ['combo130', (s) => s.bestCombo >= 130],
];

console.log(`rules ${VER}, ${N} seeds x ${TWIST_IDS.length} twists`);
console.log(`${'goal'.padEnd(22)}${WHO.map((w) => w.padStart(9)).join('')}`);
const all = new Map<string, Stat[]>();
for (const who of WHO) {
  const st: Stat[] = [];
  for (const id of TWIST_IDS) {
    const rules = rulesForTwist(id, VER);
    for (let i = 0; i < N; i++) st.push(playOne(who, `goal-${i}`, rules));
  }
  all.set(who, st);
}
for (const [name, met] of CANDIDATES) {
  const cells = WHO.map((w) => {
    const st = all.get(w) ?? [];
    return `${Math.round((100 * st.filter(met).length) / st.length)}%`.padStart(9);
  });
  console.log(`${name.padEnd(22)}${cells.join('')}`);
}
