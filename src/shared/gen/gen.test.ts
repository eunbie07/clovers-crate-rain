import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findGroups } from '../engine/board.ts';
import { advance, applyInput, createGame, getTimeline } from '../engine/game.ts';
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

void test('bot: 50 seeds complete; stats', () => {
  let early = 0;
  let total = 0;
  let maxChain = 0;
  let kos = 0;
  for (let i = 0; i < 50; i++) {
    const tl = generateHouseTimeline(DEFAULT_RULES, `bot-${i}`);
    assert.equal(validateTimeline(tl, DEFAULT_RULES).ok, true);
    if (tl.events.some((e) => e.chain >= 2 && e.t <= 20000)) early++;
    total += tl.final.score;
    maxChain = Math.max(maxChain, ...tl.events.map((e) => e.chain));
    if (tl.final.reason === 'KO') kos++;
  }
  console.log(`[bot] think=${BOT_THINK_MS}ms attack-worthy chain in first 20s: ${(early / 50) * 100}% | avg score ${Math.round(total / 50)} | max chain ${maxChain} | KO ${kos}/50`);
  assert.deepEqual(generateHouseTimeline(DEFAULT_RULES, 'bot-0'), generateHouseTimeline(DEFAULT_RULES, 'bot-0'));
  assert.ok(total > 0);
});
