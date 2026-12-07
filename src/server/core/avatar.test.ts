import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_AVATAR, avatarKey, parseAvatarCache, safeAvatarUrl, withTimeout } from './avatar.ts';

void test('safeAvatarUrl keeps https Reddit image hosts only', () => {
  const u = 'https://i.redd.it/snoovatar/avatars/nftv2_abc.png';
  assert.equal(safeAvatarUrl(u), u);
  assert.equal(safeAvatarUrl('https://www.redditstatic.com/avatars/defaults/v2/avatar_default_1.png'), 'https://www.redditstatic.com/avatars/defaults/v2/avatar_default_1.png');
  assert.equal(safeAvatarUrl('https://styles.redditmedia.com/t5_x/a.png'), 'https://styles.redditmedia.com/t5_x/a.png');
  assert.equal(safeAvatarUrl('http://i.redd.it/a.png'), null);
  assert.equal(safeAvatarUrl('https://evil.com/i.redd.it.png'), null);
  assert.equal(safeAvatarUrl('https://notredd.it/a.png'), null);
  assert.equal(safeAvatarUrl('https://i.redd.it.evil.com/a.png'), null);
  assert.equal(safeAvatarUrl('javascript:alert(1)'), null);
  assert.equal(safeAvatarUrl('not a url'), null);
  assert.equal(safeAvatarUrl(undefined), null);
  assert.equal(safeAvatarUrl(42), null);
});

void test('parseAvatarCache separates miss, cached none and cached url', () => {
  assert.equal(parseAvatarCache(undefined), undefined);
  assert.equal(parseAvatarCache(null), undefined);
  assert.equal(parseAvatarCache(NO_AVATAR), null);
  assert.equal(parseAvatarCache('https://i.redd.it/a.png'), 'https://i.redd.it/a.png');
  assert.equal(parseAvatarCache('https://evil.com/a.png'), null);
  assert.equal(avatarKey('Alice'), 'user:Alice:avatar');
});

void test('withTimeout falls back on slow or failed lookups', async () => {
  assert.equal(await withTimeout(Promise.resolve('a'), 50, null), 'a');
  assert.equal(await withTimeout(new Promise<string>((r) => setTimeout(() => r('late'), 200)), 20, null), null);
  assert.equal(await withTimeout(Promise.reject(new Error('x')), 50, null), null);
});
