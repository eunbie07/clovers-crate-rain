import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findGroups } from '../engine/board.ts';
import { advance, applyInput, attacksFromTimeline, createGame, getTimeline } from '../engine/game.ts';
import { DEFAULT_RULES, TWIST_IDS, rulesForTwist } from '../engine/rules.ts';
import { validateTimeline } from '../engine/timeline.ts';
import { BOT_THINK_MS, generateHouseTimeline } from './bot.ts';
import { OPENING_TEMPLATES, buildTemplateBoard, hintChain, pickOpening } from './openings.ts';
import { createRng } from './rng.ts';

void test('rng is deterministic and stream-independent', () => {
  const a = createRng('s', 'x');
  const b = createRng('s', 'x');
  const c = createRng('s', 'y');
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b.next()));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, () => c.next()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

void test('every opening template x mirror: no initial match, hint gives chain >= 3 in the real engine', () => {
  const rules = { ...DEFAULT_RULES, riseIntervalMs: 1e9 };
  for (const t of OPENING_TEMPLATES) {
    for (const mirror of [false, true]) {
      const board = buildTemplateBoard(rules, t, mirror, [0, 1, 2]);
      assert.equal(findGroups(board, 3).length, 0, `template ${t.id} mirror ${mirror} starts with a match`);
      const s = createGame(rules, 'tpl', { board, queue: [...t.pieces, 3] });
      const hint = t.hintMoves.map((c) => (mirror ? rules.cols - 1 - c : c));
      assert.ok(hint.length >= 1 && hint.length <= 2);
      hint.forEach((col, i) => applyInput(s, col, i * 100));
      advance(s, 5000);
      const best = Math.max(0, ...getTimeline(s).events.map((e) => e.chain));
      assert.ok(best >= 3, `template ${t.id} mirror ${mirror}: chain ${best}`);
    }
  }
});

void test('seeded openings for every twist: valid colors, no initial match, hint chain >= 3', () => {
  for (const id of TWIST_IDS) {
    const rules = rulesForTwist(id);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const o = pickOpening(rules, `day-${i}`);
      seen.add(`${o.templateId}:${o.mirror}`);
      assert.equal(findGroups(o.board, 3).length, 0);
      assert.ok(o.board.cells.every((v) => v < rules.colors));
      let height = 0;
      for (let c = 0; c < rules.cols; c++) for (let r = 0; r < rules.rows; r++) if ((o.board.cells[r * rules.cols + c] ?? -1) >= 0) height = Math.max(height, r + 1);
      assert.equal(height, rules.startRows, `${id} start rows`);
      assert.ok(hintChain(rules, o.board, o.pieces, o.hintMoves) >= 3, `${id} seed ${i}`);
      const g = createGame(rules, `day-${i}`);
      assert.deepEqual(g.queue.slice(0, 2), o.pieces);
    }
    assert.ok(seen.size >= 8, `${id}: opening variety ${seen.size}`);
  }
});

void test('house bot: every twist completes without KO, attacks spread across the game, deterministic', () => {
  for (const id of TWIST_IDS) {
    const rules = rulesForTwist(id);
    const n = 40;
    let total = 0;
    let attacks = 0;
    let late = 0;
    let maxChain = 0;
    for (let i = 0; i < n; i++) {
      const seed = `bot-${id}-${i}`;
      const tl = generateHouseTimeline(rules, seed);
      assert.equal(validateTimeline(tl, rules).ok, true);
      assert.notEqual(tl.final.reason, 'KO', `${id} seed ${i}: house ghost KO`);
      const atk = attacksFromTimeline(rules, seed, tl);
      attacks += atk.length;
      late += atk.filter((a) => a.arriveT >= rules.durationMs / 2).length;
      total += tl.final.score;
      maxChain = Math.max(maxChain, ...tl.events.map((e) => e.chain));
    }
    console.log(`[bot] ${id} think=${BOT_THINK_MS}ms avg score ${Math.round(total / n)} | attacks/game ${(attacks / n).toFixed(2)} (2nd half ${(late / n).toFixed(2)}) | max chain ${maxChain}`);
    assert.ok(attacks / n >= 3, `${id}: too few attacks`);
    assert.ok(late / n >= 1, `${id}: no late-game attacks`);
    assert.deepEqual(generateHouseTimeline(rules, `bot-${id}-0`), generateHouseTimeline(rules, `bot-${id}-0`));
  }
});
