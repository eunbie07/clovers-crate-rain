import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulesForTwist } from '../../shared/engine/rules.ts';
import { generateHouseTimeline } from '../../shared/gen/bot.ts';
import { HOUSE_NAME } from '../../shared/api.ts';
import { finalDayIndex, hallEntryFor, hallFromHash, hallHas, parseHallEntry, writeHallEntry, type HallStore } from './hall.ts';
import { DAY_MS, MAX_RUN_AGE_MS, dayString } from './throne.ts';
import { LAUNCH_DAY_INDEX } from '../../shared/social.ts';

const BASE = LAUNCH_DAY_INDEX + 100;
const rules = rulesForTwist('classic');
const house = generateHouseTimeline(rules, 'day-1');
const houseChain = house.events.reduce((m, e) => Math.max(m, e.chain), 0);

/** In-memory HSETNX/HGETALL with the Redis semantics the hall relies on. */
const fakeStore = () => {
  const data = new Map<string, Record<string, string>>();
  const store: HallStore & { hGetAll: (key: string) => Promise<Record<string, string>> } = {
    hSetNX: async (key, field, value) => {
      const h = data.get(key) ?? {};
      if (field in h) return 0;
      data.set(key, { ...h, [field]: value });
      return 1;
    },
    hGetAll: async (key) => ({ ...(data.get(key) ?? {}) }),
  };
  return store;
};

void test('hallEntryFor: human Golden Carrot holder', () => {
  const e = hallEntryFor(BASE, { user: 'Alice', score: 1412, timeline: house }, house, 5);
  assert.deepEqual(e, { day: dayString(BASE), dayIndex: BASE, user: 'Alice', score: 1412, bestChain: houseChain, house: false });
});

void test('hallEntryFor: house-held day is kept as Bramble the fox, a day nobody played is skipped', () => {
  const e = hallEntryFor(BASE, null, house, 2);
  assert.equal(e?.user, HOUSE_NAME);
  assert.equal(e?.house, true);
  assert.equal(e?.score, house.final.score);
  assert.equal(hallEntryFor(BASE, null, house, 0), null);
  assert.equal(hallEntryFor(BASE, null, null, 4), null);
});

void test('writeHallEntry is idempotent: the first write for a day wins', async () => {
  const s = fakeStore();
  const first = hallEntryFor(BASE, { user: 'Alice', score: 1412, timeline: house }, null, 1);
  assert.ok(first);
  assert.equal(await writeHallEntry(s, 'hall', first), true);
  assert.equal(await writeHallEntry(s, 'hall', { ...first, user: 'Mallory', score: 9999 }), false);
  const h = await s.hGetAll('hall');
  assert.equal(Object.keys(h).length, 1);
  assert.equal(hallFromHash(h)[0]?.user, 'Alice');
  assert.equal(hallHas(h, BASE), true);
  assert.equal(hallHas(h, 20_001), false);
});

void test('hallFromHash: newest first, capped, corrupt fields skipped', async () => {
  const s = fakeStore();
  for (const i of [3, 1, 20, 7, 2, 15, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 16]) {
    const e = hallEntryFor(BASE + i, i % 5 === 0 ? null : { user: `u${i}`, score: i, timeline: house }, house, 1);
    assert.ok(e);
    await writeHallEntry(s, 'hall', e);
  }
  await s.hSetNX('hall', 'junk', '{not json');
  const list = hallFromHash(await s.hGetAll('hall'));
  assert.equal(list.length, 14);
  assert.deepEqual(
    list.map((e) => e.dayIndex - BASE),
    [20, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]
  );
  assert.equal(list[0]?.house, true);
  assert.equal(list[0]?.user, HOUSE_NAME);
  assert.deepEqual(hallFromHash(undefined), []);
});

void test('parseHallEntry rejects bad shapes', () => {
  assert.equal(parseHallEntry('{"day":"x","dayIndex":1.5,"user":"a","score":1,"bestChain":1,"house":false}'), null);
  assert.equal(parseHallEntry('{"day":"x","dayIndex":1,"user":"","score":1,"bestChain":1,"house":false}'), null);
  assert.equal(parseHallEntry('null'), null);
});

void test('finalDayIndex: a day is final once its 2 h submit window after midnight has passed', () => {
  const midnight = 20_001 * DAY_MS;
  const grace = MAX_RUN_AGE_MS + 60_000;
  assert.equal(finalDayIndex(midnight + grace - 1), 19_999);
  assert.equal(finalDayIndex(midnight + grace), 20_000);
  assert.equal(finalDayIndex(midnight + 5 * 3_600_000), 20_000);
});

void test('pre-launch days are never recorded or listed', () => {
  const pre = LAUNCH_DAY_INDEX - 1;
  assert.equal(hallEntryFor(pre, { user: 'Alice', score: 1, timeline: house }, house, 3), null);
  const mk = (dayIndex: number) =>
    JSON.stringify({ day: dayString(dayIndex), dayIndex, user: 'u', score: 1, bestChain: 1, house: false });
  const h = { a: mk(pre), b: mk(LAUNCH_DAY_INDEX) };
  assert.deepEqual(hallFromHash(h).map((e) => e.dayIndex), [LAUNCH_DAY_INDEX]);
});
