// The flat view's compact HUD: your score (blue, left), the clock and the day's twist (centre), the
// rival's name and score (orange, right) with Bramble's "+N chain xM" tag under it, the tug bar;
// at the bottom the crate now and the next two, best chain, combo, bonks and the Sound toggle.
// Text is only written when it changed.

import { tileKind } from './art.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  parent.append(e);
  return e;
};

const crateIcon = (parent: HTMLElement, cls: string): SVGUseElement => {
  const wrap = el('span', cls, parent);
  wrap.innerHTML = '<svg viewBox="0 0 128 128" aria-hidden="true"><use href="#fv-t0"/></svg>';
  const use = wrap.querySelector('use');
  if (!(use instanceof SVGUseElement)) throw new Error('flat hud: crate icon');
  return use;
};

export class FlatHud {
  readonly top: HTMLElement;
  readonly bottom: HTMLElement;
  readonly mute: HTMLButtonElement;
  private you: HTMLElement;
  private rival: HTMLElement;
  private rivalName: HTMLElement;
  private time: HTMLElement;
  private sub: HTMLElement;
  private tag: HTMLElement;
  private tagMain: HTMLElement;
  private tagSub: HTMLElement;
  private tugFill: HTMLElement;
  private tugKnob: HTMLElement;
  private queue: SVGUseElement[] = [];
  private best: HTMLElement;
  private combo: HTMLElement;
  private bonks: HTMLElement;
  private text = new Map<HTMLElement, string>();
  private tugW = 100;
  private twist = '';
  private tugLast = '';

  constructor(root: HTMLElement, youName: string) {
    this.top = el('header', 'fv-top', root);
    const row = el('div', 'fv-top-row', this.top);
    const you = el('div', 'fv-side fv-you', row);
    el('span', 'fv-lbl', you, youName);
    this.you = el('span', 'fv-num', you, '0');
    const clock = el('div', 'fv-clock', row);
    this.time = el('span', 'fv-time fv-num', clock, '45.0');
    this.sub = el('span', 'fv-sub', clock);
    const rival = el('div', 'fv-side fv-rival', row);
    this.rivalName = el('span', 'fv-lbl', rival);
    this.rival = el('span', 'fv-num', rival, '0');
    this.tag = el('span', 'fv-tag', rival);
    this.tag.setAttribute('aria-hidden', 'true');
    this.tagMain = el('b', '', this.tag);
    this.tagSub = el('span', '', this.tag);
    const tug = el('div', 'fv-tug', this.top);
    tug.setAttribute('aria-hidden', 'true');
    this.tugFill = el('div', 'fv-tug-fill', tug);
    this.tugKnob = el('div', 'fv-tug-knob', tug);

    this.bottom = el('footer', 'fv-bot', root);
    const q = el('div', 'fv-queue', this.bottom);
    const now = el('div', 'fv-q fv-q-now', q);
    el('span', 'fv-q-lbl', now, 'Now');
    this.queue.push(crateIcon(now, 'fv-q-icon big'));
    const next = el('div', 'fv-q', q);
    el('span', 'fv-q-lbl', next, 'Next');
    const nrow = el('div', 'fv-q-row', next);
    this.queue.push(crateIcon(nrow, 'fv-q-icon'), crateIcon(nrow, 'fv-q-icon'));
    const stats = el('div', 'fv-stats', this.bottom);
    const stat = (label: string, cls = ''): HTMLElement => {
      const d = el('div', `fv-stat${cls}`, stats);
      el('span', 'fv-stat-lbl', d, label);
      return el('b', 'fv-num', d, '0');
    };
    this.best = stat('Best');
    this.combo = stat('Combo');
    this.bonks = stat('Bonks', ' fv-stat-bonks');
    this.mute = el('button', 'fv-mute', this.bottom);
    this.mute.type = 'button';
    this.mute.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4Z" fill="currentColor"/><path class="fv-wave" d="M16 8.5q2.6 3.5 0 7M18.6 6q4.4 6 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="fv-slash" d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span>Sound</span>';
  }

  private set(e: HTMLElement, v: string): void {
    if (this.text.get(e) === v) return;
    this.text.set(e, v);
    e.textContent = v;
  }

  setDay(rivalName: string, twistName: string, twistLine: string): void {
    this.set(this.rivalName, rivalName);
    this.twist = twistName;
    this.sub.title = twistLine;
  }

  setRivalLabel(text: string): void {
    this.set(this.rivalName, text);
  }

  show(on: boolean): void {
    this.top.classList.toggle('off', !on);
    this.bottom.classList.toggle('off', !on);
  }

  /** Measures the tug bar (layout only). */
  measure(): void {
    this.tugW = this.tugFill.parentElement?.clientWidth ?? 100;
    this.tugLast = '';
  }

  setScores(you: number, rival: number, ratio: number): void {
    this.set(this.you, String(you));
    this.set(this.rival, String(rival));
    const r = Math.max(0.03, Math.min(0.97, ratio));
    const key = r.toFixed(3);
    if (key === this.tugLast) return;
    this.tugLast = key;
    this.tugFill.style.transform = `scaleX(${key})`;
    this.tugKnob.style.transform = `translate3d(${(r * this.tugW).toFixed(1)}px,0,0)`;
  }

  setTime(sec: number): void {
    this.set(this.time, sec.toFixed(1));
  }

  /** The line under the clock: Sundown, an incoming volley, or the day's twist. */
  setSub(text: string | null, kind: '' | 'warn' | 'dusk'): void {
    this.set(this.sub, text ?? this.twist);
    const cls = `fv-sub${kind ? ` ${kind}` : ''}`;
    if (this.sub.className !== cls) this.sub.className = cls;
  }

  setQueue(queue: readonly number[]): void {
    for (let i = 0; i < this.queue.length; i++) {
      const u = this.queue[i];
      const v = queue[i];
      if (!u || v === undefined) continue;
      const k = String(tileKind(v));
      if (u.dataset.k === k) continue;
      u.dataset.k = k;
      u.setAttribute('href', `#fv-t${k}`);
    }
  }

  setStats(best: number, combo: number, bonks: number): void {
    this.set(this.best, String(best));
    this.set(this.combo, `x${combo.toFixed(2)}`);
    this.set(this.bonks, String(bonks));
  }

  /** Bramble's tag under the rival score (null hides it). */
  setTag(main: string | null, sub = '', gain = false): void {
    this.tag.classList.toggle('on', main !== null);
    this.tag.classList.toggle('gain', gain);
    if (main === null) return;
    this.set(this.tagMain, main);
    this.set(this.tagSub, sub);
  }

  setMuted(m: boolean): void {
    this.mute.setAttribute('aria-pressed', String(!m));
  }
}
