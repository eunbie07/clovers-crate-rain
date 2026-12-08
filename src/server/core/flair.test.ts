import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAMPION_FLAIR_TEXT, syncChampionFlair, type FlairOps } from './flair.ts';

/** In-memory subreddit: per-user flair text, the app's record, and today's holder. */
const fakeSub = (init: { holder: string | null; stored: string | null; flairs?: Record<string, string> }) => {
  const s = { holder: init.holder, stored: init.stored, flairs: { ...init.flairs } };
  const calls: string[] = [];
  const ops: FlairOps = {
    holder: async () => s.holder,
    stored: async () => s.stored,
    store: async (user) => {
      s.stored = user;
    },
    flairText: async (user) => s.flairs[user] ?? null,
    set: async (user) => {
      calls.push(`set ${user}`);
      s.flairs[user] = CHAMPION_FLAIR_TEXT;
    },
    remove: async (user) => {
      calls.push(`remove ${user}`);
      delete s.flairs[user];
    },
  };
  return { s, ops, calls };
};

void test('a takeover moves the flair from the previous holder to the new one', async () => {
  const { s, ops, calls } = fakeSub({ holder: 'bob', stored: 'alice', flairs: { alice: CHAMPION_FLAIR_TEXT } });
  assert.equal(await syncChampionFlair(ops), true);
  assert.deepEqual(calls, ['remove alice', 'set bob']);
  assert.equal(s.stored, 'bob');
  assert.deepEqual(s.flairs, { bob: CHAMPION_FLAIR_TEXT });
});

void test('a new day held by the house rival takes the flair off yesterday holder', async () => {
  const { s, ops } = fakeSub({ holder: null, stored: 'alice', flairs: { alice: CHAMPION_FLAIR_TEXT } });
  assert.equal(await syncChampionFlair(ops), true);
  assert.equal(s.stored, null);
  assert.deepEqual(s.flairs, {});
});

void test('already in sync: no Reddit calls', async () => {
  const { ops, calls } = fakeSub({ holder: 'bob', stored: 'bob', flairs: { bob: CHAMPION_FLAIR_TEXT } });
  assert.equal(await syncChampionFlair(ops), true);
  assert.deepEqual(calls, []);
});

void test('a flair changed since the app set it is left alone', async () => {
  const { s, ops, calls } = fakeSub({ holder: 'bob', stored: 'alice', flairs: { alice: 'Carrot Mod' } });
  await syncChampionFlair(ops);
  assert.deepEqual(calls, ['set bob']);
  assert.equal(s.flairs.alice, 'Carrot Mod');
});

void test('a user the record does not name is never touched', async () => {
  const { s, ops, calls } = fakeSub({ holder: null, stored: null, flairs: { carol: CHAMPION_FLAIR_TEXT } });
  await syncChampionFlair(ops);
  assert.deepEqual(calls, []);
  assert.equal(s.flairs.carol, CHAMPION_FLAIR_TEXT);
});

void test('a failed clear still crowns the holder', async () => {
  const { s, ops } = fakeSub({ holder: 'bob', stored: 'alice', flairs: { alice: CHAMPION_FLAIR_TEXT } });
  ops.remove = async () => {
    throw new Error('reddit down');
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await syncChampionFlair(ops), true);
  } finally {
    console.warn = warn;
  }
  assert.equal(s.stored, 'bob');
  assert.equal(s.flairs.bob, CHAMPION_FLAIR_TEXT);
});

void test('a failed set throws and leaves the record, so the next sync retries', async () => {
  const { s, ops } = fakeSub({ holder: 'bob', stored: 'alice', flairs: { alice: CHAMPION_FLAIR_TEXT } });
  ops.set = async () => {
    throw new Error('reddit down');
  };
  await assert.rejects(syncChampionFlair(ops));
  assert.equal(s.stored, 'alice');
});

void test('racing takeovers converge on the confirmed holder', async () => {
  // alice's sync read holder "alice"; bob took the throne and synced before alice's sync wrote.
  const { s, ops } = fakeSub({ holder: 'alice', stored: 'carol', flairs: { carol: CHAMPION_FLAIR_TEXT } });
  const aliceSync = { ...ops };
  let first = true;
  aliceSync.set = async (user) => {
    await ops.set(user);
    if (first) {
      first = false;
      // bob's whole sync runs between alice's set and her record write.
      s.holder = 'bob';
      await syncChampionFlair(ops);
    }
  };
  assert.equal(await syncChampionFlair(aliceSync), true);
  assert.equal(s.stored, 'bob');
  assert.deepEqual(s.flairs, { bob: CHAMPION_FLAIR_TEXT });
});
