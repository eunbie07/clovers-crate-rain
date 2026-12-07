// Shared by record.mjs / capture.mjs: pins the page's Date to the demo day and replays the solver's
// tap plan (tools/demo-solver.ts -> demo-plan.json) in-page, so tap times match game ms closely.
import fs from 'fs';
const here = new URL('.', import.meta.url).pathname;
export const DAY = '2026-12-07';
export const plan = JSON.parse(fs.readFileSync(here + 'demo-plan.json', 'utf8'));
export const events = JSON.parse(fs.readFileSync(here + 'demo-events.json', 'utf8'));

/** Shifts Date (not performance.now) to noon UTC of DAY, so the offline client uses that day's seed/twist/ghost. */
export const pinDate = (ctx) =>
  ctx.addInitScript((iso) => {
    const RD = Date;
    const off = RD.parse(iso) - RD.now();
    class D extends RD {
      constructor(...a) {
        if (a.length) super(...a);
        else super(RD.now() + off);
      }
      static now() {
        return RD.now() + off;
      }
    }
    window.Date = D;
  }, `${DAY}T12:00:00Z`);

/**
 * Clicks "Siege the Throne" and schedules every tap in-page. Column -> canvas x follows layoutFor in
 * src/client/scenes/Play.ts (tall phone / side panel / wide desktop) and the FIT-scaled camera.
 * mousedown goes to the canvas, mouseup to window (Phaser's mouse listeners). window.__demoT() = game ms.
 */
export const startPlan = (page, taps = plan) =>
  page.evaluate((taps) => {
    const canvas = document.querySelector('#game-container canvas');
    const WORLD_W = 540, cols = 6, rows = 10;
    const gw = canvas.width, gh = canvas.height;
    // Play.ts: wide only online (offline the narrow sheet is centred).
    const wide = !document.getElementById('app').classList.contains('offline') &&
      window.matchMedia('(min-width: 1000px) and (min-aspect-ratio: 4/3)').matches;
    let L;
    if (wide) {
      const cell = 84, boardX = WORLD_W + 22, boardTop = 76;
      L = { cell, boardX, boardTop, w: boardX + cols * cell + 22, h: boardTop + rows * cell + 26 };
    } else {
      const top = 290;
      const fit = Math.floor((WORLD_W * (gh / gw) - top - 26) / rows);
      const cell = Math.min(84, Math.floor((WORLD_W - 36) / cols), fit);
      L = cell >= 70
        ? { cell, boardX: (WORLD_W - cols * cell) / 2, boardTop: top, w: WORLD_W, h: top + rows * cell + 26 }
        : { cell: 68, boardX: 18, boardTop: 214, w: WORLD_W, h: 214 + rows * 68 + 26 };
    }
    const zoom = Math.min(gw / L.w, gh / L.h);
    const camX = L.w / 2 - gw / (2 * zoom), camY = L.h / 2 - gh / (2 * zoom);
    const rect = canvas.getBoundingClientRect();
    const k = rect.width / gw;
    const at = (c) => ({
      x: rect.left + ((L.boardX + (c + 0.5) * L.cell - camX) * zoom) * k,
      y: rect.top + ((L.boardTop + rows * L.cell * 0.55 - camY) * zoom) * k,
    });
    const tap = (c) => {
      const { x, y } = at(c);
      const o = { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, view: window };
      canvas.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: 1 }));
      window.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 }));
    };
    document.getElementById('start-btn').click();
    const t0 = performance.now(); // Play.startRun sets startAt synchronously inside this click
    window.__demoT = () => performance.now() - t0;
    window.__demoLate = [];
    let i = 0;
    const step = () => {
      while (i < taps.length && window.__demoT() >= taps[i].t) {
        window.__demoLate.push(Math.round(window.__demoT() - taps[i].t));
        tap(taps[i++].col);
      }
      if (i < taps.length) setTimeout(step, Math.max(0, Math.min(8, taps[i].t - window.__demoT() - 2)));
    };
    step();
    return { gw, gh, cell: L.cell, xs: [0, 1, 2, 3, 4, 5].map((c) => Math.round(at(c).x)) };
  }, taps);

/** Waits until game time reaches t ms. */
export const waitGameT = async (page, t) => {
  await page.waitForFunction((t) => window.__demoT && window.__demoT() >= t, t, { polling: 'raf', timeout: 60000 });
};

/** Feedback: the result card score vs the solver's score. */
export const readResult = (page) =>
  page.evaluate(() => ({
    title: document.getElementById('result-title')?.textContent ?? '',
    score: Number((document.getElementById('r-score')?.textContent ?? '').replace(/,/g, '')),
    late: window.__demoLate ?? [],
  }));
