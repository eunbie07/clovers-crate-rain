// The garden game's HUD: cream cards over the canvas (markup in ./markup). Writes to the DOM only
// when a shown value changes.

import { drawProduceIcon as drawIcon } from './produce';
import { cueScreen } from './cue';

/** Lookups stay inside the view root (the host page has its own cards and ids). */
let scope: HTMLElement = document.documentElement;
export const setHudRoot = (root: HTMLElement): void => {
  scope = root;
};
/** Elements this page does not have (the garden's own cards) are detached stand-ins. */
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => (scope.querySelector(`#${id}`) ?? document.createElement('div')) as T;

export type ResultView = {
  win: boolean;
  ko: boolean;
  you: number;
  rival: number;
  rivalName: string;
  bestChain: number;
  smashed: number;
  taken: number;
  /** Rabbit Run extras (null in Classic). */
  rabbit: { bonks: number; close: number } | null;
  /** This device's record after this run (best, streak), the share line and tomorrow's teaser. */
  daily: { best: number; newBest: boolean; streak: number; share: string; tomorrow: string } | null;
};

export type CalloutKind = '' | 'small' | 'rival' | 'good';

/** Message priority: one message on screen at a time, a higher (or equal) one replaces it. */
export const PRIO = { info: 1, chain: 2, danger: 3, bonk: 4 } as const;

/** Fox tag candidate spots (see placeFoxTag). */
const TAG_SPOTS = 5;
/** Half the pop-in overshoot (g-tag-in peaks at scale 1.15 about the tag's centre). */
const TAG_OVERSHOOT = 0.075;

export class Hud {
  private hud = $('hud');
  private top = $('top');
  private bottom = $('bottom');
  private you = $('you-score');
  private rival = $('rival-score');
  private time = $('time');
  private tugYou = $('tug-you');
  private tugKnob = $('tug-knob');
  private lastStand = $('laststand');
  private lsMult = $('ls-mult');
  private callouts = $('callouts');
  private slot = this.callouts.querySelector<HTMLElement>('.callout-slot')!;
  // Sizes the per-frame placers need, measured once after a text or size change (-1: measure again),
  // so a frame does not force a layout after its own style writes.
  private calloutH = -1;
  private bubbleW = -1;
  private bubbleH = -1;
  private tagW = -1;
  private tagH = -1;
  private viewW = -1;
  private viewH = -1;
  /** Top of the bottom bar (CSS px from the view's top), measured with viewW. */
  private barTop = -1;
  /** Candidate spot the fox tag used last frame (kept while it stays clear, so it does not hop). */
  private tagSpot = -1;
  /** Screen px per world unit near the fox (from the badge's projected size; a guess until seen). */
  private unitPx = 40;
  /** A wind-up tag (not a score gain) is on screen: the matching chip under the clock hides. */
  private windupTag = false;
  private volleyReq: { text: string | null; secs: number; urgent: boolean } = { text: null, secs: 0, urgent: false };
  /** What holds the one message slot (a callout or the bubble over Clover) and until when. */
  private shown: { text: string; prio: number; until: number } | null = null;
  private slotT = 0;
  private calloutKey = '';
  private best = $('best');
  private bubble = $('bubble');
  private bubbleT = 0;
  private foxTag = $('fox-tag');
  private foxTagMain: string | null = null;
  private foxTagSub = '';
  private foxTagGain = false;
  /** Fox tag candidate spots (top-left, CSS px), reused every frame. */
  private readonly spotL = new Float64Array(TAG_SPOTS);
  private readonly spotT = new Float64Array(TAG_SPOTS);
  /** This frame's fox tag geometry for tagCost() (reused, no per-frame objects). */
  private readonly tagBox = { w: 0, h: 0, minL: 0, maxR: 0, minT: 0, maxB: 0, fl: 0, ft: 0, fr: 0, fb: 0, badge: false, bl: 0, bt: 0, br: 0, bb: 0 };
  /** Last written fox tag position (rounded CSS px). */
  private tagX = NaN;
  private tagY = NaN;
  private combo = $('combo');
  private smashed = $('smashed');
  private mute = $<HTMLButtonElement>('mute');
  private q = [$<HTMLCanvasElement>('q0'), $<HTMLCanvasElement>('q1'), $<HTMLCanvasElement>('q2')];
  private qShown = [-2, -2, -2];
  private cache = new Map<HTMLElement, string>();
  private startCard = $('card-start');
  private resultCard = $('card-result');
  private pauseCard = $('card-pause');
  private volleyKey = '';
  private volleyMini = $('volley-mini');
  private clock = scope.querySelector<HTMLElement>('.clock');

  onStart: () => void = () => {};
  onAgain: () => void = () => {};
  onResume: () => void = () => {};
  onMute: () => void = () => {};
  onShare: () => void = () => {};

  constructor() {
    $('btn-start').addEventListener('click', () => this.onStart());
    $('btn-again').addEventListener('click', () => this.onAgain());
    $('btn-resume').addEventListener('click', () => this.onResume());
    $('btn-share').addEventListener('click', () => this.onShare());
    this.mute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onMute();
    });
    for (const c of scope.querySelectorAll<HTMLCanvasElement>('canvas.crest-ico')) {
      const g = c.getContext('2d');
      if (g) drawIcon(g, Number(c.dataset.crest ?? 0), c.width);
    }
  }

  private set(el: HTMLElement, text: string): void {
    if (this.cache.get(el) === text) return;
    this.cache.set(el, text);
    el.textContent = text;
  }

  /** Screen space the HUD covers (for the camera fit). `dock` is set when the panels sit on the left. */
  insets(): { top: number; bottom: number; dock: number } {
    const t = this.top.getBoundingClientRect();
    const b = this.bottom.getBoundingClientRect();
    const r = scope.getBoundingClientRect();
    scope.style.setProperty('--top-h', `${Math.round(t.bottom - r.top)}px`);
    // Same test as the docked-panel @container rule in garden.css (the view root, not the window).
    const docked = r.width >= 900 && r.width >= r.height * 1.25;
    const dock = docked ? Math.max(t.right, b.right) - r.left : 0;
    return { top: t.bottom - r.top + 6, bottom: r.bottom - b.top + 6, dock };
  }

  setDay(rivalName: string, dayLine: string, twistTag: string, twistLine: string): void {
    for (const el of scope.querySelectorAll<HTMLElement>('.rival-ref')) el.textContent = rivalName;
    this.set($('rival-name'), rivalName);
    this.set($('start-day'), dayLine);
    this.set($('twist-tag'), twistTag);
    this.set($('start-twist'), twistLine);
  }

  showHud(on: boolean): void {
    this.hud.classList.toggle('hidden-hud', !on);
    // The callouts are a polite live region: silent while the HUD is hidden (the attract loop).
    this.callouts.toggleAttribute('aria-hidden', !on);
  }

  setScores(you: number, rival: number, ratio: number): void {
    this.set(this.you, String(you));
    this.set(this.rival, String(rival));
    const pct = `${(ratio * 100).toFixed(1)}%`;
    if (this.cache.get(this.tugYou) !== pct) {
      this.cache.set(this.tugYou, pct);
      this.tugYou.style.width = pct;
      this.tugKnob.style.left = pct;
    }
  }

  /** Crate Rain on Reddit: relabels the rival's score (setDay puts the name back). */
  setRivalLabel(text: string): void {
    this.set($('rival-name'), text);
  }

  setTime(sec: number): void {
    this.set(this.time, sec.toFixed(1));
    const low = sec < 10;
    if (this.time.classList.contains('low') !== low) this.time.classList.toggle('low', low);
  }

  setQueue(queue: number[]): void {
    for (let i = 0; i < 3; i++) {
      const v = queue[i] ?? -1;
      if (this.qShown[i] === v) continue;
      this.qShown[i] = v;
      const c = this.q[i];
      const g = c?.getContext('2d');
      if (c && g) drawIcon(g, v, c.width);
    }
  }

  setStats(best: number, comboMult: number, smashed: number): void {
    this.set(this.best, String(best));
    this.set(this.combo, `x${comboMult.toFixed(2)}`);
    this.set(this.smashed, String(smashed));
  }

  /**
   * Incoming acorns: a short chip in the score card under the clock (in place of the twist tag), so
   * it never covers the board or runs off a narrow screen. `text` null hides it.
   */
  setVolley(text: string | null, secs: number, urgent: boolean): void {
    this.volleyReq = { text, secs, urgent };
    this.applyVolley();
  }

  private applyVolley(): void {
    const { secs, urgent } = this.volleyReq;
    // The "<name> winds up" chip says what Bramble's tag already says: only one of them shows.
    const text = !urgent && this.windupTag ? null : this.volleyReq.text;
    if (text === null) {
      if (!this.volleyMini.hidden) {
        this.volleyMini.hidden = true;
        this.clock?.classList.remove('volley-on');
      }
      this.volleyKey = '';
      return;
    }
    if (this.volleyMini.hidden) {
      this.volleyMini.hidden = false;
      this.clock?.classList.add('volley-on');
    }
    this.set(this.volleyMini, `${text} ${secs.toFixed(1)}s`);
    const key = urgent ? 'u' : 'n';
    if (key !== this.volleyKey) {
      this.volleyKey = key;
      this.volleyMini.classList.toggle('urgent', urgent);
    }
  }

  setLastStand(on: boolean, mult: string): void {
    if (this.lastStand.hidden === on) this.lastStand.hidden = !on;
    this.set(this.lsMult, mult);
  }

  /** True when a message of priority `prio` may take the slot now. */
  private free(prio: number): boolean {
    const sh = this.shown;
    return !sh || performance.now() >= sh.until || prio >= sh.prio;
  }

  /**
   * One message at a time, in one slot over the board: a message of equal or higher priority
   * (PRIO: bonk > danger > chain > info) replaces the one on screen, a lower one is dropped.
   * Short words only. Where the slot sits is set by `placeCallouts`.
   */
  callout(text: string, kind: CalloutKind = '', prio: number = PRIO.info): void {
    const now = performance.now();
    if (this.shown && now < this.shown.until && this.shown.text === text) return;
    if (!this.free(prio)) return;
    this.hideBubble();
    const el = document.createElement('div');
    el.className = `callout ${kind}`;
    el.textContent = text;
    this.slot.replaceChildren(el);
    this.calloutH = -1;
    // Shrink to fit the slot width.
    const max = this.slot.clientWidth;
    if (max > 0 && el.offsetWidth > max) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * max) / el.offsetWidth}px`;
    const dur = prio >= PRIO.danger ? 1100 : 1000;
    el.style.animationDuration = `${dur}ms`;
    this.shown = { text, prio, until: now + dur };
    window.clearTimeout(this.slotT);
    this.slotT = window.setTimeout(() => {
      el.remove();
      this.calloutH = -1;
    }, dur + 30);
  }

  private hideBubble(): void {
    window.clearTimeout(this.bubbleT);
    this.bubble.hidden = true;
  }

  /** Rabbit Run: a short comic word over the rabbit; placed every frame by `placeBubble`. */
  say(text: string, kind: 'rival' | 'good', prio: number = PRIO.bonk): void {
    if (!this.free(prio)) return;
    // The bubble is the message slot while it shows: the callout line clears.
    window.clearTimeout(this.slotT);
    this.slot.replaceChildren();
    this.calloutH = -1;
    this.shown = { text, prio, until: performance.now() + 1000 };
    const b = this.bubble;
    b.textContent = text;
    this.bubbleW = -1;
    b.className = `bubble ${kind}`;
    void b.offsetWidth; // restart the pop animation
    b.classList.add('bubble-in');
    b.hidden = false;
    window.clearTimeout(this.bubbleT);
    this.bubbleT = window.setTimeout(() => (b.hidden = true), 1000);
  }

  /** Puts the bubble's tail at (x, y) CSS px. */
  placeBubble(x: number, y: number): void {
    if (this.bubble.hidden) return;
    if (this.bubbleW < 0) {
      this.bubbleW = this.bubble.offsetWidth;
      this.bubbleH = this.bubble.offsetHeight;
    }
    // The `translate` property (not `transform`): the pop animation's `scale` must not scale the offset.
    this.bubble.style.translate = `${Math.round(x - this.bubbleW / 2)}px ${Math.round(y - this.bubbleH - 8)}px`;
  }

  /**
   * Bramble's tag (beside him, never over the planter's top rail): `main` big, `sub` small; null
   * hides it. `gain` styles it as a score gain. Pops when the big line changes.
   */
  setFoxTag(main: string | null, sub = '', gain = false): void {
    if (main === this.foxTagMain && (main === null || (sub === this.foxTagSub && gain === this.foxTagGain))) return;
    const popped = main !== null && main !== this.foxTagMain;
    this.foxTagMain = main;
    this.foxTagSub = sub;
    this.foxTagGain = gain;
    this.tagW = -1;
    const windup = main !== null && !gain;
    if (windup !== this.windupTag) {
      this.windupTag = windup;
      this.applyVolley();
    }
    const el = this.foxTag;
    el.hidden = main === null;
    if (main === null) return;
    (el.firstElementChild as HTMLElement).textContent = main;
    (el.lastElementChild as HTMLElement).textContent = sub;
    el.className = gain ? 'fox-tag gain' : 'fox-tag';
    if (popped) {
      void el.offsetWidth; // restart the pop animation
      el.classList.add('fox-tag-in');
    }
  }

  /**
   * Places Bramble's tag near his head (top centre at (x, y - 18) CSS px): the first of these spots
   * that keeps it off his head, the crate's badge (cueScreen, one frame old), the top HUD (above
   * `minY`), the bottom bar and the screen edges: right of him, left of him, under the top HUD on
   * the far side, under him. The last spot is kept while it stays clear.
   */
  placeFoxTag(x: number, y: number, minY: number): void {
    const el = this.foxTag;
    if (el.hidden) return;
    if (this.viewW < 0) {
      this.viewW = scope.clientWidth;
      this.viewH = scope.clientHeight;
      const r = scope.getBoundingClientRect();
      this.barTop = this.bottom.getBoundingClientRect().top - r.top;
      if (!(this.barTop > 0)) this.barTop = this.viewH;
      this.tagW = -1;
    }
    const vw = this.viewW;
    const vh = this.viewH;
    // On a narrow screen: one line.
    const compact = vw < 560;
    if (el.classList.contains('compact') !== compact) {
      el.classList.toggle('compact', compact);
      this.tagW = -1;
    }
    if (this.tagW < 0) {
      this.tagW = el.offsetWidth;
      this.tagH = el.offsetHeight;
    }
    const w = this.tagW;
    const h = this.tagH;
    // Edge margins: 8 px plus the pop-in overshoot (scale 1.15 about the tag's centre).
    const mx = 8 + Math.ceil(w * TAG_OVERSHOOT);
    const my = 8 + Math.ceil(h * TAG_OVERSHOOT);
    // The badge on screen (CSS px), padded.
    const cs = cueScreen;
    const brx = (cs.rx / 2) * vw;
    const bry = (cs.ry / 2) * vh;
    // The badge is about 1.8 world units across (a bit more in the lock snap).
    if (cs.visible && brx > 2) this.unitPx += (brx / 0.9 - this.unitPx) * 0.5;
    const u = this.unitPx;
    const pad = 6;
    const bx = ((cs.x + 1) / 2) * vw;
    const by = ((1 - cs.y) / 2) * vh;
    const b = this.tagBox;
    b.badge = cs.visible;
    b.bl = bx - brx - pad;
    b.bt = by - bry - pad;
    b.br = bx + brx + pad;
    b.bb = by + bry + pad;
    // Bramble: head top at (x, y - 18); ears above, body and perch below, tail to his right.
    const hx = x;
    const hy = y - 18;
    b.fl = hx - 0.7 * u;
    b.fr = hx + 0.8 * u;
    b.ft = hy - 0.3 * u;
    b.fb = hy + 1.7 * u;
    b.w = w;
    b.h = h;
    b.minL = mx;
    b.maxR = vw - mx;
    b.minT = Math.max(minY, my);
    b.maxB = Math.min(this.barTop - 4, vh - my);
    const midY = Math.max(b.minT, hy + 0.5 * u - h / 2);
    // Candidates: right of him, left of him, under the top HUD on the far side, under him, the near side.
    const L = this.spotL;
    const T = this.spotT;
    L[0] = b.fr + pad;
    T[0] = midY;
    L[1] = b.fl - pad - w;
    T[1] = midY;
    L[2] = hx > vw / 2 ? mx : vw - mx - w;
    T[2] = b.minT;
    L[3] = hx - w / 2;
    T[3] = b.fb + pad;
    L[4] = hx > vw / 2 ? vw - mx - w : mx;
    T[4] = b.minT;
    let pick = this.tagSpot >= 0 && this.tagSpot < TAG_SPOTS && this.tagCost(L[this.tagSpot]!, T[this.tagSpot]!) === 0 ? this.tagSpot : -1;
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < TAG_SPOTS; i++) {
        const c = this.tagCost(L[i]!, T[i]!);
        if (c < best) {
          best = c;
          pick = i;
        }
        if (c === 0) break;
      }
    }
    this.tagSpot = pick;
    // Always inside the view (margins above), whichever spot won.
    const left = Math.round(Math.min(Math.max(b.minL, L[pick]!), Math.max(b.minL, vw - mx - w)));
    const top = Math.round(Math.min(Math.max(b.minT, T[pick]!), Math.max(b.minT, b.maxB - h)));
    if (left !== this.tagX || top !== this.tagY) {
      this.tagX = left;
      this.tagY = top;
      el.style.translate = `${left}px ${top}px`;
    }
  }

  /** How bad a tag spot is (top-left l, t; this.tagBox holds this frame's geometry): 0 when clear. */
  private tagCost(l: number, t: number): number {
    const b = this.tagBox;
    const r = l + b.w;
    const bot = t + b.h;
    let c = 0;
    if (l < b.minL || r > b.maxR || t < b.minT - 1 || bot > b.maxB) c += 1e6;
    c += Hud.overlap(l, t, r, bot, b.fl, b.ft, b.fr, b.fb) * 4;
    if (b.badge) c += Hud.overlap(l, t, r, bot, b.bl, b.bt, b.br, b.bb) * 8;
    return c;
  }

  private static overlap(l: number, t: number, r: number, b: number, L: number, T: number, R: number, B: number): number {
    return Math.max(0, Math.min(r, R) - Math.max(l, L)) * Math.max(0, Math.min(b, B) - Math.max(t, T));
  }

  clearCallouts(): void {
    this.hideBubble();
    this.shown = null;
    window.clearTimeout(this.slotT);
    this.slot.replaceChildren();
    this.calloutH = -1;
  }

  /** Forgets every cached size (call after the view is resized). */
  remeasure(): void {
    this.calloutH = this.bubbleW = this.tagW = this.viewW = -1;
    this.tagSpot = -1;
  }

  /** Puts the callout column at (centre x, top y) with a width, in CSS px. Writes only on change. */
  placeCallouts(cx: number, top: number, width: number, docked: boolean): void {
    const key = `${Math.round(cx)},${Math.round(top)},${Math.round(width)},${docked}`;
    if (key === this.calloutKey) return;
    this.calloutKey = key;
    this.calloutH = -1;
    const st = this.callouts.style;
    st.left = `${Math.round(cx - width / 2)}px`;
    st.top = `${Math.round(top)}px`;
    st.width = `${Math.round(width)}px`;
    this.callouts.classList.toggle('docked', docked);
  }

  /** Height of the callout slot (CSS px). */
  calloutHeight(): number {
    if (this.calloutH < 0) this.calloutH = this.callouts.offsetHeight;
    return this.calloutH;
  }

  setMuted(m: boolean): void {
    // A toggle that says its state: "Sound on" pressed, "Sound off" not (aria-pressed for screen readers).
    this.mute.classList.toggle('off', m);
    this.mute.textContent = m ? 'Sound off' : 'Sound on';
    this.mute.setAttribute('aria-pressed', String(!m));
  }

  showStart(on: boolean): void {
    this.startCard.hidden = !on;
  }

  showPause(on: boolean): void {
    this.pauseCard.hidden = !on;
  }

  showResult(r: ResultView | null): void {
    if (!r) {
      this.resultCard.hidden = true;
      return;
    }
    const diff = r.you - r.rival;
    $('result-kicker').textContent = r.ko ? 'Planter full' : r.win ? 'You win today' : 'Not this time';
    $('result-title').textContent = r.win ? 'Best garden on the hill!' : `${r.rivalName} wins the ribbon`;
    $('result-margin').textContent = r.ko
      ? 'The crates piled over the top rail.'
      : r.win
        ? `Ahead by ${diff} points.`
        : diff === 0
          ? 'A tie goes to the fox.'
          : `Short by ${-diff} points.`;
    $('r-you').textContent = String(r.you);
    $('r-rival').textContent = String(r.rival);
    $('r-chain').textContent = String(r.bestChain);
    $('r-smashed').textContent = String(r.smashed);
    $('r-taken').textContent = String(r.taken);
    $('r-bonks-row').hidden = $('r-close-row').hidden = !r.rabbit;
    if (r.rabbit) {
      $('r-bonks').textContent = String(r.rabbit.bonks);
      $('r-close').textContent = String(r.rabbit.close);
    }
    const d = r.daily;
    $('r-best').textContent = d ? String(d.best) : '-';
    $('r-newbest').hidden = !d?.newBest;
    $('r-streak').textContent = d ? `${d.streak} ${d.streak === 1 ? 'day' : 'days'}` : '-';
    $('share-line').textContent = d?.share ?? '';
    $('r-tomorrow').textContent = d?.tomorrow ?? '';
    $('btn-share').textContent = 'Copy result';
    this.resultCard.hidden = false;
  }

  /** Feedback on the share button after a copy attempt. */
  shareDone(ok: boolean): void {
    $('btn-share').textContent = ok ? 'Copied' : 'Select the line above';
  }
}
