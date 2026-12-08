// The garden game's HUD: cream cards over the canvas (markup in ./markup). Writes to the DOM only
// when a shown value changes.

import { artKind, drawProduceIcon as drawIcon } from './produce';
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

export type CalloutKind = '' | 'small' | 'rival' | 'good' | 'good small' | 'chain c2' | 'chain c3' | 'chain c4' | 'chain c5';

/** The chain callout's look: gold, a size step per chain length up to 5 (garden.css .callout.chain). */
export function chainKind(step: number): CalloutKind {
  return step >= 5 ? 'chain c5' : step === 4 ? 'chain c4' : step === 3 ? 'chain c3' : 'chain c2';
}

/** Message priority: one message on screen at a time, a higher (or equal) one replaces it. */
export const PRIO = { info: 1, chain: 2, danger: 3, bonk: 4 } as const;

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
  /** Last written fox tag position (rounded CSS px). */
  private tagX = NaN;
  private tagY = NaN;
  private tagTail = NaN;
  /** Right edge of the rival's score (CSS px from the view's left), measured with viewW. */
  private rivalR = -1;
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
  /** This run's rival callouts: "Passed <name>!" once, "Close race!" once (reset by clearCallouts). */
  private passed = false;
  private closeShown = false;
  private live = false;
  private youNow = 0;
  private remain = 0;
  private rivalNow = 0;
  private flashT = 0;

  onStart: () => void = () => {};
  /** The header changed height (the Sundown chip came or went): the view re-frames and re-places what sits under it. */
  onLayout: () => void = () => {};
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
    // The rival's side narrows when the clock column widens (the acorn chip): fit the name again.
    if (typeof ResizeObserver === 'function') {
      let lastW = -1;
      new ResizeObserver(() => {
        const w = $('rival-name').clientWidth;
        if (w === lastW) return;
        lastW = w;
        this.fitRival();
      }).observe($('rival-name'));
    }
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
    this.fitRival();
    this.set($('start-day'), dayLine);
    this.set($('twist-tag'), twistTag);
    this.set($('start-twist'), twistLine);
  }

  showHud(on: boolean): void {
    this.hud.classList.toggle('hidden-hud', !on);
    this.live = on;
    // The callouts are a polite live region: silent while the HUD is hidden (the attract loop).
    this.callouts.toggleAttribute('aria-hidden', !on);
  }

  setScores(you: number, rival: number, ratio: number): void {
    // A short scale punch on Clover's score when it goes up in play (none with reduced motion: CSS).
    if (this.live && you > this.youNow) {
      this.you.classList.remove('punch');
      void this.you.offsetWidth;
      this.you.classList.add('punch');
    }
    this.youNow = you;
    this.set(this.you, you.toLocaleString('en-US'));
    this.set(this.rival, rival.toLocaleString('en-US'));
    this.rivalNow = rival;
    // Last 10 seconds within 10% of the rival: "Close race!" once a run. Below danger, so it never cuts
    // off the Sundown callout (it waits for the slot); styled good only when Clover is not behind.
    if (this.live && !this.closeShown && this.remain > 0 && this.remain < 10 && rival > 0 && Math.abs(you - rival) * 10 <= rival && this.free(PRIO.chain)) {
      this.closeShown = true;
      this.callout('Close race!', you >= rival ? 'good' : '', PRIO.chain);
    }
    const pct = `${(ratio * 100).toFixed(1)}%`;
    if (this.cache.get(this.tugYou) !== pct) {
      this.cache.set(this.tugYou, pct);
      this.tugYou.style.width = pct;
      this.tugKnob.style.left = pct;
    }
  }

  /**
   * Callout text for taking the lead the first time this run, once the rival has scored:
   * "Passed <name>!" (the fox is just "Bramble"); null after that. takePass() commits it.
   */
  passText(name: string): string | null {
    if (this.passed || this.rivalNow <= 0) return null;
    return `Passed ${name.replace(/ the fox$/, '')}!`;
  }

  /** Marks this run's pass as shown, with a flash of the tug bar; returns the text. */
  takePass(text: string): string {
    this.passed = true;
    const bar = this.tugYou.parentElement;
    if (bar) {
      bar.classList.remove('tug-flash');
      void bar.offsetWidth;
      bar.classList.add('tug-flash');
      window.clearTimeout(this.flashT);
      this.flashT = window.setTimeout(() => bar.classList.remove('tug-flash'), 1000);
    }
    return text;
  }

  /** Crate Rain on Reddit: relabels the rival's score (setDay puts the name back). */
  setRivalLabel(text: string): void {
    this.set($('rival-name'), text);
    this.fitRival();
  }

  /**
   * The rival's label shows the whole name (Reddit names run to 20 characters): a Reddit name keeps
   * its case, a long one shrinks to fit its side (down to 9 px), then takes two lines.
   */
  private fitRival(): void {
    const el = $('rival-name');
    el.classList.toggle('user', (el.textContent ?? '').startsWith('u/'));
    el.style.fontSize = '';
    el.classList.remove('wrap');
    const w = el.clientWidth;
    if (w <= 0 || el.scrollWidth <= w) return;
    let f = Math.max(9, Math.floor(((parseFloat(getComputedStyle(el).fontSize) * w) / el.scrollWidth) * 2) / 2);
    el.style.fontSize = `${f}px`;
    // Rounding can leave a pixel over: step down, and at 9 px take two lines.
    while (el.scrollWidth > el.clientWidth && f > 9) el.style.fontSize = `${(f -= 0.5)}px`;
    if (el.scrollWidth > el.clientWidth) el.classList.add('wrap');
  }

  setTime(sec: number): void {
    this.remain = sec;
    this.set(this.time, sec.toFixed(1));
    const low = sec < 10;
    if (this.time.classList.contains('low') !== low) this.time.classList.toggle('low', low);
    const last = sec > 0 && sec < 5;
    if (this.time.classList.contains('last5') !== last) this.time.classList.toggle('last5', last);
  }

  setQueue(queue: number[]): void {
    for (let i = 0; i < 3; i++) {
      const v = artKind(queue[i] ?? -1);
      if (this.qShown[i] === v) continue;
      this.qShown[i] = v;
      const c = this.q[i];
      const g = c?.getContext('2d');
      if (c && g) drawIcon(g, v, c.width);
    }
  }

  setStats(best: number, comboMult: number, smashed: number): void {
    this.set(this.best, String(best));
    // "x1.3", not "x1.30" (Number drops the trailing zero; x1.15 keeps both digits).
    this.set(this.combo, `x${Number(comboMult.toFixed(2))}`);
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
    this.set(this.lsMult, mult);
    if (this.lastStand.hidden === on) {
      this.lastStand.hidden = !on;
      this.onLayout();
    }
  }

  /** True when a message of priority `prio` may take the slot now. */
  free(prio: number): boolean {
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
    // The chain look paints its gold gradient in a ::after copy of the text (garden.css .callout.chain).
    if (kind.startsWith('chain')) el.dataset.text = text;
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
  setFoxTag(main: string | null, sub = '', gain = false, say = false): void {
    if (main === this.foxTagMain && (main === null || (sub === this.foxTagSub && gain === this.foxTagGain))) return;
    const popped = main !== null && main !== this.foxTagMain;
    this.foxTagMain = main;
    this.foxTagSub = sub;
    this.foxTagGain = gain;
    this.tagW = -1;
    // `say`: a lead line in his bubble, neither a gain nor a wind-up (the clock chip stays).
    const windup = main !== null && !gain && !say;
    if (windup !== this.windupTag) {
      this.windupTag = windup;
      this.applyVolley();
    }
    const el = this.foxTag;
    el.hidden = main === null;
    if (main === null) return;
    (el.firstElementChild as HTMLElement).textContent = main;
    (el.lastElementChild as HTMLElement).textContent = sub;
    el.className = gain ? 'fox-tag gain' : say ? 'fox-tag say' : 'fox-tag';
    if (popped) {
      void el.offsetWidth; // restart the pop animation
      el.classList.add('fox-tag-in');
    }
  }

  /**
   * Places Bramble's tag on the rival's side, so his gains never read as Clover's: right-aligned under
   * the rival's score (top `minY`, CSS px), its tail pointing down at Bramble's head (x). Docked (wide
   * screens, the scores sit in the left panel): just right of his head (x, y - 18). Kept 8 px plus
   * the pop-in overshoot inside the view and never on the left half. Writes only on change.
   */
  placeFoxTag(x: number, y: number, minY: number, docked: boolean): void {
    const el = this.foxTag;
    if (el.hidden) return;
    if (this.viewW < 0) {
      this.viewW = scope.clientWidth;
      this.viewH = scope.clientHeight;
      const r = scope.getBoundingClientRect();
      this.barTop = this.bottom.getBoundingClientRect().top - r.top;
      if (!(this.barTop > 0)) this.barTop = this.viewH;
      this.rivalR = this.rival.getBoundingClientRect().right - r.left;
      this.tagW = -1;
    }
    const vw = this.viewW;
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
    // Screen px per world unit near the fox (from the badge's projected size; a guess until seen).
    const cs = cueScreen;
    const brx = (cs.rx / 2) * vw;
    if (cs.visible && brx > 2) this.unitPx += (brx / 0.9 - this.unitPx) * 0.5;
    const hy = y - 18;
    let l: number;
    let t: number;
    if (docked) {
      l = x + 0.8 * this.unitPx + 6;
      t = hy + 0.5 * this.unitPx - h / 2;
    } else {
      l = (this.rivalR > 0 ? this.rivalR : vw - mx) - w;
      t = minY;
    }
    // The right half where it fits; a tag wider than that (chain x4 / 4 acorns at you at 315 px) keeps its right edge in view.
    const left = Math.round(Math.max(mx, Math.min(Math.max(vw / 2, l), vw - mx - w)));
    const top = Math.round(Math.max(minY, my, Math.min(t, this.barTop - 4 - h)));
    // The tail sits over Bramble's head where it can (CSS px from the tag's left).
    const tail = Math.round(Math.max(14, Math.min(w - 14, x - left)));
    if (left !== this.tagX || top !== this.tagY) {
      this.tagX = left;
      this.tagY = top;
      el.style.translate = `${left}px ${top}px`;
    }
    if (tail !== this.tagTail) {
      this.tagTail = tail;
      el.style.setProperty('--tail', `${tail}px`);
    }
    el.classList.toggle('docked', docked);
  }

  clearCallouts(): void {
    this.passed = false;
    this.closeShown = false;
    this.hideBubble();
    this.shown = null;
    window.clearTimeout(this.slotT);
    this.slot.replaceChildren();
    this.calloutH = -1;
  }

  /** Forgets every cached size (call after the view is resized). */
  remeasure(): void {
    this.calloutH = this.bubbleW = this.tagW = this.viewW = -1;
    this.fitRival();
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
    // A corner icon toggle labelled "Sound": pressed while sound is on (aria-pressed), the icon
    // shows waves or a cross.
    this.mute.classList.toggle('off', m);
    this.mute.setAttribute('aria-pressed', String(!m));
    this.mute.title = m ? 'Sound off' : 'Sound on';
  }

  /** Wide screens: the panel right of the planter (today's twist and rule, the rival and the score to beat). */
  setSideInfo(twist: string, rule: string, rival: string, score: number): void {
    this.set($('si-twist'), twist);
    this.set($('si-rule'), rule);
    this.set($('si-rival'), rival);
    $('si-rival').title = rival;
    this.set($('si-score'), score.toLocaleString('en-US'));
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
