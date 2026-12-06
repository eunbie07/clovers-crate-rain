// House ghost evaluation: compares the legacy greedy house bot with the current generateHouseTimeline.
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/house-bot-eval.ts [seeds=50] [house|legacy]
//
// Metrics per twist: ghost score (mean/p10/p90), attacks per game (attacksFromTimeline) and their timing,
// max chain, KO rate, generation time, and the win rate of a human proxy that actually plays against the
// ghost (attacks land on it). Human proxy = chooseBotMove (2-ply greedy) at a fixed tempo; win = no KO and
// score > ghost score (same rule as the client result screen).

import {
  advance,
  applyInput,
  attacksFromTimeline,
  createGame,
  getTimeline,
} from '../src/shared/engine/game.ts';
import {
  TWIST_IDS,
  rulesForTwist,
  type Rules,
} from '../src/shared/engine/rules.ts';
import type { Timeline } from '../src/shared/engine/timeline.ts';
import { chooseBotMove, generateHouseTimeline } from '../src/shared/gen/bot.ts';

const N = Number(process.argv[2] ?? 50);
/** Optional: 'house' or 'legacy' to evaluate only one bot. */
const ONLY = process.argv[3];

/** Plays a game with the greedy chooser at a fixed think time (optionally against a ghost). */
const playGreedy = (
  rules: Rules,
  seed: string,
  thinkMs: number,
  opponent?: Timeline
): Timeline => {
  const s = createGame(rules, seed, opponent ? { opponent } : {});
  let t = thinkMs;
  while (!s.over && t <= rules.durationMs) {
    advance(s, t);
    if (s.over) break;
    const col = chooseBotMove(rules, s.board, s.queue[0] ?? 0, s.queue[1] ?? 0);
    if (col === null) {
      t += thinkMs;
      continue;
    }
    applyInput(s, col, t);
    while (s.res && !s.over) advance(s, s.res.nextT);
    const ended = s.lastResolveEnd;
    t = (ended !== null && ended > t ? ended : t) + thinkMs;
  }
  advance(s, rules.durationMs);
  return getTimeline(s);
};

/** The pre-change house bot: greedy chooser, 1000 ms per move. */
const legacyHouse = (rules: Rules, seed: string): Timeline =>
  playGreedy(rules, seed, 1000);

const pct = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
};
const mean = (xs: number[]): number =>
  xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const f = (x: number, d = 0): string => x.toFixed(d);

type Row = Record<string, string>;

const evaluate = (
  label: string,
  gen: (r: Rules, seed: string) => Timeline
): Row[] => {
  const rows: Row[] = [];
  for (const id of TWIST_IDS) {
    const rules = rulesForTwist(id);
    const scores: number[] = [];
    const attacks: number[] = [];
    const chains: number[] = [];
    const ms: number[] = [];
    const bucket = [0, 0, 0];
    let kos = 0;
    let win08 = 0;
    let win10 = 0;
    let humanKo = 0;
    for (let i = 0; i < N; i++) {
      const seed = `eval-${id}-${i}`;
      const t0 = performance.now();
      const tl = gen(rules, seed);
      ms.push(performance.now() - t0);
      scores.push(tl.final.score);
      if (tl.final.reason === 'KO') kos++;
      chains.push(Math.max(0, ...tl.events.map((e) => e.chain)));
      const atk = attacksFromTimeline(rules, seed, tl);
      attacks.push(atk.length);
      for (const a of atk)
        bucket[Math.min(2, Math.floor(a.arriveT / 15000))]! += 1;
      const h08 = playGreedy(rules, seed, 800, tl);
      if (h08.final.reason === 'KO') humanKo++;
      if (h08.final.reason !== 'KO' && h08.final.score > tl.final.score)
        win08++;
      const h10 = playGreedy(rules, seed, 1000, tl);
      if (h10.final.reason !== 'KO' && h10.final.score > tl.final.score)
        win10++;
    }
    rows.push({
      bot: label,
      twist: id,
      mean: f(mean(scores)),
      p10: f(pct(scores, 0.1)),
      p90: f(pct(scores, 0.9)),
      'atk/game': f(mean(attacks), 2),
      'atk 0-15/15-30/30-45s': bucket.map((b) => f(b / N, 2)).join(' / '),
      'maxChain mean/max': `${f(mean(chains), 1)} / ${Math.max(...chains)}`,
      'ghost KO': `${kos}/${N}`,
      'genMs mean/max': `${f(mean(ms), 1)} / ${f(Math.max(...ms), 1)}`,
      'proxy0.8 win': `${f((win08 / N) * 100)}%`,
      'proxy1.0 win': `${f((win10 / N) * 100)}%`,
      'proxy0.8 KO': `${humanKo}/${N}`,
    });
  }
  return rows;
};

console.log(`seeds per twist: ${N}`);
console.table([
  ...(ONLY === 'house' ? [] : evaluate('legacy', legacyHouse)),
  ...(ONLY === 'legacy' ? [] : evaluate('house', generateHouseTimeline)),
]);
