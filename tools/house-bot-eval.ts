// House ghost evaluation: plays human-proxy profiles against generateHouseTimeline (the ghost's attacks
// land on the proxy) and reports, per twist, ghost strength and proxy outcomes.
// Run: node --experimental-strip-types --no-warnings=ExperimentalWarning tools/house-bot-eval.ts \
//        [seeds=100] [thinkMs] [jitterMs] [slack] [readyFactor]
// (thinkMs/jitterMs/slack/readyFactor default to the shipped HOUSE_TUNING; pass them to try other settings.)
//
// Proxy profiles (win = no KO and score > ghost score, same rule as the client result screen):
//   A  1-ply greedy, 1.2 s/move                     (casual human)
//   B  1-ply greedy, 1.5 s/move, 15% seeded misplays (newcomer)
//   C  2-ply greedy (chooseBotMove), 1.0 s/move      (attentive player; the old proxy)

import { simulateDrop, maxHeight, type Board } from '../src/shared/engine/board.ts';
import { advance, applyInput, attacksFromTimeline, createGame, getTimeline } from '../src/shared/engine/game.ts';
import { TWIST_IDS, rulesForTwist, type Rules } from '../src/shared/engine/rules.ts';
import type { Timeline } from '../src/shared/engine/timeline.ts';
import { HOUSE_TUNING, chooseBotMove, generateHouseTimeline, type HouseTuning } from '../src/shared/gen/bot.ts';
import { createRng } from '../src/shared/gen/rng.ts';

const N = Number(process.argv[2] ?? 100);
const TUNING: HouseTuning = {
  thinkMs: Number(process.argv[3] ?? HOUSE_TUNING.thinkMs),
  jitterMs: Number(process.argv[4] ?? HOUSE_TUNING.jitterMs),
  slack: Number(process.argv[5] ?? HOUSE_TUNING.slack),
  readyFactor: Number(process.argv[6] ?? HOUSE_TUNING.readyFactor),
};

/** 1-ply greedy: maximize (chain, popped, -stack height) for the current piece only; ties -> lowest column. */
const chooseOnePly = (rules: Rules, board: Board, current: number): number | null => {
  let bestCol: number | null = null;
  let best: [number, number, number] = [-1, -1, -Infinity];
  for (let c = 0; c < rules.cols; c++) {
    const s = simulateDrop(board, c, current, rules.minMatch);
    if (!s.ok) continue;
    const sc: [number, number, number] = [s.chain, s.popped, -maxHeight(s.board)];
    const gt = sc[0] !== best[0] ? sc[0] > best[0] : sc[1] !== best[1] ? sc[1] > best[1] : sc[2] > best[2];
    if (gt) {
      best = sc;
      bestCol = c;
    }
  }
  return bestCol;
};

type Profile = { id: string; thinkMs: number; plies: 1 | 2; misplay: number };
const PROFILES: Profile[] = [
  { id: 'A 1ply@1.2s', thinkMs: 1200, plies: 1, misplay: 0 },
  { id: 'B 1ply@1.5s+15%', thinkMs: 1500, plies: 1, misplay: 0.15 },
  { id: 'C 2ply@1.0s', thinkMs: 1000, plies: 2, misplay: 0 },
];

/** Plays a proxy game against the ghost timeline (its attacks land on the proxy). */
const playProxy = (rules: Rules, seed: string, p: Profile, opponent: Timeline): Timeline => {
  const s = createGame(rules, seed, { opponent });
  const rng = createRng(seed, `proxy-misplay:${p.id}`);
  let t = p.thinkMs;
  while (!s.over && t <= rules.durationMs) {
    advance(s, t);
    if (s.over) break;
    let col: number | null;
    if (rng.next() < p.misplay) {
      const open: number[] = [];
      for (let c = 0; c < rules.cols; c++) if (simulateDrop(s.board, c, s.queue[0] ?? 0, rules.minMatch).ok) open.push(c);
      col = open.length ? (open[rng.int(open.length)] ?? null) : null;
    } else if (p.plies === 1) col = chooseOnePly(rules, s.board, s.queue[0] ?? 0);
    else col = chooseBotMove(rules, s.board, s.queue[0] ?? 0, s.queue[1] ?? 0);
    if (col === null) {
      t += p.thinkMs;
      continue;
    }
    applyInput(s, col, t);
    while (s.res && !s.over) advance(s, s.res.nextT);
    const ended = s.lastResolveEnd;
    t = (ended !== null && ended > t ? ended : t) + p.thinkMs;
  }
  advance(s, rules.durationMs);
  return getTimeline(s);
};

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const f = (x: number, d = 0): string => x.toFixed(d);
const pc = (x: number): string => `${f(x * 100)}%`;

const rows: Record<string, string>[] = [];
const avg: Record<string, { win: number[]; ko: number[] }> = {};
let ghostKo = 0;
let atkAll = 0;
let lateAll = 0;
let genMax = 0;
for (const id of TWIST_IDS) {
  const rules = rulesForTwist(id);
  const ghost: number[] = [];
  const attacks: number[] = [];
  const late: number[] = [];
  const res = PROFILES.map(() => ({ score: [] as number[], win: 0, ko: 0 }));
  for (let i = 0; i < N; i++) {
    const seed = `eval-${id}-${i}`;
    const t0 = performance.now();
    const tl = generateHouseTimeline(rules, seed, TUNING);
    genMax = Math.max(genMax, performance.now() - t0);
    if (tl.final.reason === 'KO') ghostKo++;
    ghost.push(tl.final.score);
    const atk = attacksFromTimeline(rules, seed, tl);
    attacks.push(atk.length);
    late.push(atk.filter((a) => a.arriveT >= rules.durationMs / 2).length);
    PROFILES.forEach((p, k) => {
      const h = playProxy(rules, seed, p, tl);
      const r = res[k]!;
      r.score.push(h.final.score);
      if (h.final.reason === 'KO') r.ko++;
      else if (h.final.score > tl.final.score) r.win++;
    });
  }
  atkAll += mean(attacks);
  lateAll += mean(late);
  PROFILES.forEach((p, k) => {
    const r = res[k]!;
    (avg[p.id] ??= { win: [], ko: [] }).win.push(r.win / N);
    avg[p.id]!.ko.push(r.ko / N);
    rows.push({
      twist: id,
      proxy: p.id,
      'house mean': f(mean(ghost)),
      'proxy mean': f(mean(r.score)),
      'proxy win': pc(r.win / N),
      'proxy KO': pc(r.ko / N),
      'atk/game (2nd half)': `${f(mean(attacks), 2)} (${f(mean(late), 2)})`,
    });
  });
}
console.log(`seeds/twist ${N} | tuning ${JSON.stringify(TUNING)} | ghost KO ${ghostKo} | genMs max ${f(genMax, 1)}`);
console.table(rows);
console.table(
  Object.entries(avg).map(([proxy, a]) => ({ proxy, 'win (avg twists)': pc(mean(a.win)), 'KO (avg twists)': pc(mean(a.ko)) }))
);
console.log(`house attacks/game avg ${f(atkAll / TWIST_IDS.length, 2)} (2nd half ${f(lateAll / TWIST_IDS.length, 2)})`);
console.log(
  `SUMMARY ${JSON.stringify(TUNING)} ` +
    Object.entries(avg).map(([p, a]) => `${p.split(' ')[0]} win ${pc(mean(a.win))} KO ${pc(mean(a.ko))}`).join(' | ') +
    ` | atk ${f(atkAll / TWIST_IDS.length, 2)} late ${f(lateAll / TWIST_IDS.length, 2)} | ghostKO ${ghostKo} | genMax ${f(genMax, 0)}ms`
);
