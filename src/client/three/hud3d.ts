// In-play HUD of the 3D view: plain DOM over the canvas, fed one HudState per frame by view3d.ts
// (from RunDriver.hud). Rewritten for chain-duel from the reference hud.ts: same information as the
// 2D Play.ts HUD (timer, tug-of-war, checkpoint gap / neck and neck, next pieces, combo, best chain,
// INCOMING band, rise bar, callouts, Last Stand, smash tip). Names are user data: textContent only.

import type { HudState } from '../run.ts';
import { CREST_COLORS, drawCrest2D } from './crests';

const div = (cls: string, parent?: HTMLElement): HTMLDivElement => {
  const d = document.createElement('div');
  d.className = cls;
  parent?.appendChild(d);
  return d;
};

const span = (cls: string, parent: HTMLElement): HTMLSpanElement => {
  const s = document.createElement('span');
  s.className = cls;
  parent.appendChild(s);
  return s;
};

export type CalloutStyle = '' | 'small' | 'good' | 'rival' | 'big';

const PIPS = 5;
const MAX_BOULDERS = 8;
const MAX_CALLOUTS = 3;

export class Hud3D {
  readonly root: HTMLDivElement;
  readonly top: HTMLDivElement;
  readonly rise: HTMLDivElement;
  onMute: () => void = () => {};
  private readonly timer: HTMLDivElement;
  private readonly youScore: HTMLDivElement;
  private readonly rivalScore: HTMLDivElement;
  private readonly rivalName: HTMLDivElement;
  private readonly mid: HTMLDivElement;
  private readonly tugYou: HTMLDivElement;
  private readonly queue: HTMLCanvasElement[] = [];
  private readonly queueIds: number[] = [-1, -1, -1];
  private readonly comboText: HTMLDivElement;
  private readonly pips: HTMLSpanElement[] = [];
  private readonly comboBar: HTMLDivElement;
  private readonly best: HTMLDivElement;
  private readonly band: HTMLDivElement;
  private readonly bandText: HTMLDivElement;
  private readonly bandBar: HTMLDivElement;
  private readonly boulders: HTMLSpanElement[] = [];
  private readonly riseFill: HTMLDivElement;
  private readonly callouts: HTMLDivElement;
  private readonly frame: HTMLDivElement;
  private readonly tip: HTMLDivElement;
  private readonly marks: HTMLDivElement[] = [];
  private readonly mute: HTMLButtonElement;
  private notice: HTMLDivElement | null = null;
  /** Width the INCOMING text may use (CSS px), measured on relayout (no reflow per frame). */
  private bandRoom = 0;
  private readonly timers = new Set<number>();
  private last = { timer: '', score: -1, ghost: -1, mid: '', midCls: '', combo: '', best: -1, band: '', bandCls: '' };

  constructor(parent: HTMLElement, cols: number) {
    this.root = div('v3-hud', parent);
    this.frame = div('v3-frame v3-hidden', this.root);
    this.top = div('v3-top', this.root);

    const row = div('v3-row', this.top);
    const you = div('v3-side v3-you', row);
    div('v3-name', you).textContent = 'You';
    this.youScore = div('v3-score', you);
    this.timer = div('v3-timer', row);
    const rival = div('v3-side v3-rival', row);
    this.rivalName = div('v3-name', rival);
    this.rivalScore = div('v3-score', rival);
    this.mute = document.createElement('button');
    this.mute.type = 'button';
    this.mute.className = 'v3-mute';
    this.mute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onMute();
    });
    this.mute.addEventListener('pointerdown', (e) => e.stopPropagation());
    row.appendChild(this.mute);

    this.mid = div('v3-mid', this.top);
    const tug = div('v3-tug', this.top);
    this.tugYou = div('v3-tug-you', tug);

    const stats = div('v3-row v3-stats', this.top);
    const q = div('v3-queue', stats);
    for (let i = 0; i < 3; i++) {
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 48;
      q.appendChild(c);
      this.queue.push(c);
    }
    const combo = div('v3-combo', stats);
    this.comboText = div('v3-combo-text', combo);
    const pips = div('v3-pips', combo);
    for (let i = 0; i < PIPS; i++) this.pips.push(span('', pips));
    this.comboBar = div('', div('v3-combo-bar', combo));
    this.best = div('v3-best', stats);

    this.band = div('v3-band v3-hidden', this.top);
    const brow = div('v3-band-row', this.band);
    this.bandText = div('v3-band-text', brow);
    const bould = div('v3-boulders', brow);
    for (let i = 0; i < MAX_BOULDERS; i++) this.boulders.push(span('', bould));
    this.bandBar = div('', div('v3-band-bar', this.band));

    this.rise = div('v3-rise', this.root);
    this.riseFill = div('', this.rise);
    this.callouts = div('v3-callouts', this.root);
    this.tip = div('v3-tip v3-hidden', this.root);
    for (let c = 0; c < cols; c++) {
      const m = div('v3-mark v3-hidden', this.root);
      m.textContent = '▼';
      this.marks.push(m);
    }
  }

  setMuted(m: boolean): void {
    this.mute.textContent = m ? '🔇' : '🔊';
    this.mute.setAttribute('aria-label', m ? 'Sound off' : 'Sound on');
  }

  /** Re-measures size-dependent pieces (call on relayout). */
  measure(): void {
    const boulders = Math.min(MAX_BOULDERS, 3) * 11;
    this.bandRoom = Math.max(0, this.band.clientWidth - 12 - boulders);
  }

  /** Bottom edge of the top panel (CSS px from the root top), for the camera fit. */
  topInset(): number {
    return this.top.offsetTop + this.top.offsetHeight + 6;
  }

  private drawQueue(i: number, id: number): void {
    const c = this.queue[i];
    if (!c || this.queueIds[i] === id) return;
    this.queueIds[i] = id;
    const g = c.getContext('2d');
    if (!g) return;
    const col = CREST_COLORS[id];
    g.clearRect(0, 0, 48, 48);
    g.fillStyle = col?.css ?? '#5a5148';
    g.fillRect(0, 0, 48, 48);
    drawCrest2D(g, id, 24, 24, 34);
  }

  update(h: HudState): void {
    const L = this.last;
    if (h.timer !== L.timer) {
      this.timer.textContent = h.timer;
      this.timer.classList.toggle('v3-low', h.timerLow);
      L.timer = h.timer;
    }
    if (h.score !== L.score) this.youScore.textContent = String((L.score = h.score));
    if (h.ghostScore !== L.ghost) this.rivalScore.textContent = String((L.ghost = h.ghostScore));
    if (this.rivalName.textContent !== h.ghostName) {
      this.rivalName.textContent = h.ghostName;
      this.rivalName.title = h.ghostName;
    }
    this.tugYou.style.width = `${(Math.min(1, Math.max(0, h.tug)) * 100).toFixed(1)}%`;

    let mid = '';
    let midCls = 'v3-mid';
    if (h.checkpoint) {
      mid = h.checkpoint.text;
      midCls += h.checkpoint.diff > 0 ? ' v3-ahead' : h.checkpoint.diff < 0 ? ' v3-behind' : '';
    } else if (h.neck) {
      mid = 'NECK AND NECK';
      midCls += ' v3-neck';
    }
    if (mid !== L.mid) this.mid.textContent = L.mid = mid;
    if (midCls !== L.midCls) this.mid.className = L.midCls = midCls;

    for (let i = 0; i < 3; i++) this.drawQueue(i, h.queue[i] ?? -1);

    if (h.comboText !== L.combo) this.comboText.textContent = L.combo = h.comboText;
    this.pips.forEach((p, i) => p.classList.toggle('v3-on', i < h.comboStacks));
    this.comboBar.style.width = `${(Math.min(1, Math.max(0, h.comboFrac)) * 100).toFixed(0)}%`;
    if (h.bestChain !== L.best) this.best.textContent = `Best chain ${(L.best = h.bestChain)}`;

    const b = h.band;
    this.band.classList.toggle('v3-hidden', b === null);
    if (b) {
      const room = this.bandRoom;
      // The long copy ("<rival>'s 3-chain: volley in 2.1s") only when it fits (≈7 px per char).
      const text = b.longText && room > b.longText.length * 7 ? b.longText : b.text;
      if (text !== L.band) this.bandText.textContent = L.band = text;
      const cls = b.early ? 'v3-band' : 'v3-band v3-urgent';
      if (cls !== L.bandCls) this.band.className = L.bandCls = cls;
      this.bandBar.style.width = `${(b.frac * 100).toFixed(1)}%`;
      this.boulders.forEach((s, i) => s.classList.toggle('v3-hidden', i >= Math.min(MAX_BOULDERS, b.pending)));
    } else L.bandCls = '';

    this.riseFill.style.width = `${(h.rise * 100).toFixed(1)}%`;
    this.rise.classList.toggle('v3-warn', h.riseWarn);
    this.frame.classList.toggle('v3-hidden', !h.lastStand);
  }

  /** Landing marks over the columns the oldest volley will hit (screen points, or null to hide). */
  setMarks(points: ({ x: number; y: number } | null)[]): void {
    this.marks.forEach((m, i) => {
      const p = points[i];
      m.classList.toggle('v3-hidden', !p);
      if (p) {
        m.style.left = `${p.x.toFixed(0)}px`;
        m.style.top = `${p.y.toFixed(0)}px`;
      }
    });
  }

  private later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  callout(text: string, style: CalloutStyle = ''): void {
    const el = div(style ? `v3-callout v3-${style}` : 'v3-callout', this.callouts);
    el.textContent = text;
    while (this.callouts.childElementCount > MAX_CALLOUTS) this.callouts.firstElementChild?.remove();
    this.later(() => el.remove(), 1700);
  }

  banner(text: string): void {
    const el = div('v3-banner', this.root);
    el.textContent = text;
    this.later(() => el.remove(), 2300);
  }

  floater(x: number, y: number, text: string, size: number, late: boolean): void {
    const el = div(late ? 'v3-floater v3-late' : 'v3-floater', this.root);
    el.textContent = text;
    el.style.left = `${x.toFixed(0)}px`;
    el.style.top = `${y.toFixed(0)}px`;
    el.style.fontSize = `${size}px`;
    this.later(() => el.remove(), 1050);
  }

  showTip(text: string | null): void {
    this.tip.classList.toggle('v3-hidden', text === null);
    if (text !== null) this.tip.textContent = text;
  }

  get tipShown(): boolean {
    return !this.tip.classList.contains('v3-hidden');
  }

  /** Clears transient pieces (new run / new board). */
  clear(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    this.callouts.replaceChildren();
    this.root.querySelectorAll('.v3-banner, .v3-floater').forEach((e) => e.remove());
    this.showTip(null);
    this.setMarks([]);
  }

  /** In-view message (graphics reset); with `button`, a button that calls `onClick`. */
  showNotice(text: string | null, button?: { label: string; onClick: () => void }): void {
    this.notice?.remove();
    this.notice = null;
    if (text === null) return;
    const n = div('v3-notice', this.root);
    const p = div('', n);
    p.textContent = text;
    if (button) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = button.label;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        button.onClick();
      });
      n.appendChild(b);
    }
    n.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.notice = n;
  }

  destroy(): void {
    this.clear();
    this.root.remove();
  }
}
