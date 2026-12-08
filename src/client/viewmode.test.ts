import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseView, debugFlag, forcedView } from './viewmode.ts';
import { QualityLadder, SETTLE, WINDOW, GAP_MS, pixelRatioFor, shadowsFor, particlesFor } from './quality.ts';

void test('forcedView / debugFlag parse the query', () => {
  assert.equal(forcedView('?view=2d'), '2d');
  assert.equal(forcedView('?a=1&view=3d'), '3d');
  assert.equal(forcedView('?view=4d'), null);
  assert.equal(forcedView(''), null);
  assert.equal(debugFlag('?debug=1'), true);
  assert.equal(debugFlag('?debug=0'), false);
});

void test('chooseView: query wins, then WebGL, then the session fallback', () => {
  assert.deepEqual(chooseView({ search: '', fallback: null, webgl: true }), { view: '3d', reason: 'default' });
  assert.equal(chooseView({ search: '?view=2d', fallback: null, webgl: true }).view, '2d');
  assert.equal(chooseView({ search: '', fallback: 'slow-frames', webgl: true }).view, '2d');
  assert.equal(chooseView({ search: '?view=3d', fallback: 'slow-frames', webgl: true }).view, '3d');
  assert.equal(chooseView({ search: '?view=3d', fallback: null, webgl: false }).view, '2d');
  assert.equal(chooseView({ search: '', fallback: null, webgl: false }).reason, 'no-webgl');
});

const feed = (q: QualityLadder, ms: number, frames: number) => {
  const acts = [];
  for (let i = 0; i < frames; i++) {
    const a = q.frame(ms);
    if (a.kind !== 'none') acts.push(a);
  }
  return acts;
};

void test('quality ladder: fast frames settle at full quality', () => {
  const q = new QualityLadder();
  assert.deepEqual(feed(q, 16, SETTLE + WINDOW * 3), []);
  assert.equal(q.step, 'full');
  assert.equal(q.done, true);
});

void test('quality ladder: slow frames step down dpr -> shadows -> particles -> fallback', () => {
  const q = new QualityLadder();
  const acts = feed(q, 60, (SETTLE + WINDOW) * 4);
  assert.deepEqual(
    acts.map((a) => (a.kind === 'lower' ? a.step : a.kind)),
    ['lowDpr', 'noShadows', 'noParticles', 'fallback']
  );
});

void test('quality ladder: recovering after one step stops there', () => {
  const q = new QualityLadder();
  assert.deepEqual(feed(q, 60, SETTLE + WINDOW).map((a) => a.kind), ['lower']);
  assert.deepEqual(feed(q, 20, (SETTLE + WINDOW) * 3), []);
  assert.equal(q.step, 'lowDpr');
  assert.equal(q.done, true);
});

void test('quality ladder: long gaps (hidden tab, pause) are ignored', () => {
  const q = new QualityLadder();
  const acts = [];
  for (let i = 0; i < 400; i++) {
    const a = q.frame(i % 10 === 0 ? GAP_MS + 1 : 16);
    if (a.kind !== 'none') acts.push(a);
  }
  assert.deepEqual(acts, []);
  assert.equal(q.step, 'full');
});

void test('quality step settings', () => {
  assert.equal(pixelRatioFor('full', 3), 2);
  assert.equal(pixelRatioFor('lowDpr', 3), 1);
  assert.equal(shadowsFor('noShadows'), false);
  assert.equal(shadowsFor('lowDpr'), true);
  assert.equal(particlesFor('noParticles'), false);
});
