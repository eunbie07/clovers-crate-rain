import {
  canRunAsUser,
  exitExpandedMode,
  getWebViewMode,
  navigateTo,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';
import {
  loadLog,
  loadToday,
  shareRun,
  startRun,
  submitRun,
  subscribe,
  TWIST_INFO,
  type Today,
} from './data';
import { readStore, unlockAudio, writeStore } from './audio';
import { sfx } from './garden/audio';
import { setMusicScene, stopMusic, type MusicScene } from './music';
import type { RunOpponent, RunResult } from './run.ts';
import type { FailReason, PlayHost, PlayView, PlayViewFactory } from './playview.ts';
import {
  CREATOR,
  HOUSE_LABEL,
  HOUSE_NAME,
  MAX_PLAYS_PER_DAY,
  type LogResponse,
  type SubmitResponse,
} from '../shared/api';
import { comebackOf, dayNumber, formatCountdown, msUntilNextUtcDay, shareRival, shareText, streakNudge, streakTitle } from '../shared/social';
import type { Timeline } from '../shared/engine/timeline';
import { twistForDay } from '../shared/engine/rules';
import { chains3Of, dailyGoal, goalMet, type DailyGoal } from '../shared/goal';

const NO_PLAYS_MSG = 'No ranked runs left. Back tomorrow.';
const NEW_DAY_MSG = 'New day, new garden.';
const DAY_MS = 86_400_000;
/** Fresh id for one start attempt (kept across a retry after a lost response). */
const newNonce = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

const el = (id: string): HTMLElement => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e;
};

const button = (id: string): HTMLButtonElement => {
  const e = el(id);
  if (!(e instanceof HTMLButtonElement))
    throw new Error(`#${id} is not a button`);
  return e;
};

const setText = (id: string, text: string | null): void => {
  const e = el(id);
  e.textContent = text ?? '';
  e.classList.toggle('hidden', !text);
};

const displayName = (name: string): string =>
  name === HOUSE_NAME ? HOUSE_LABEL : `u/${name}`;

const streakText = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * Renders the Carrot Log + top-10 leaderboard into a .board container (textContent only: names
 * are user data) and shows its `wrapId` disclosure when there is anything to show. With `empty`,
 * a board with no entries shows that line instead of hiding (the desktop side column). With
 * `hall`, the Hall of Hoppers follows (always shown, with an empty line when nobody has been crowned).
 */
const renderBoard = (id: string, wrapId: string, data: LogResponse, empty?: string, hall = false): void => {
  const box = el(id);
  box.replaceChildren();
  const avatars = data.avatars ?? {};
  /** `lines`: text, or [text, username] for a row that shows that user's Snoovatar when known. */
  const section = (title: string, tag: 'ul' | 'ol', lines: (string | [string, string])[]) => {
    if (lines.length === 0) return;
    const h = document.createElement('h2');
    h.textContent = title;
    const list = document.createElement(tag);
    for (const line of lines) {
      const li = document.createElement('li');
      const [text, user] = typeof line === 'string' ? [line, null] : line;
      const url = user ? avatars[user] : undefined;
      if (url) {
        const img = document.createElement('img');
        img.className = 'row-avatar hidden';
        img.alt = '';
        img.onload = () => img.classList.remove('hidden');
        img.src = url;
        li.append(img);
      }
      li.append(text);
      list.append(li);
    }
    box.append(h, list);
  };
  section(
    "Today's holders",
    'ul',
    data.log
      .slice(0, 5)
      .map((e): [string, string] => [
        e.user === e.prev
          ? `${displayName(e.user)} raised their record: ${e.score.toLocaleString('en-US')}`
          : `${displayName(e.user)} took it from ${displayName(e.prev)}: ${e.score.toLocaleString('en-US')}`,
        e.user,
      ])
  );
  section(
    "Today's best",
    'ol',
    data.leaderboard.map((e) => `${displayName(e.username)} · ${e.score.toLocaleString('en-US')}`)
  );
  if (empty && box.childElementCount === 0) {
    const h = document.createElement('h2');
    h.textContent = "Today's holders";
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = empty;
    box.append(h, p);
  }
  if (hall) {
    const lines = (data.hall ?? []).map((e): [string, string] => [
      `Day ${dayNumber(e.dayIndex)} · ${e.house ? HOUSE_LABEL : displayName(e.user)} · ${e.score.toLocaleString('en-US')}`,
      e.house ? HOUSE_NAME : e.user,
    ]);
    section('Hall of Hoppers', 'ul', lines);
    if (lines.length === 0) {
      const h = document.createElement('h2');
      h.textContent = 'Hall of Hoppers';
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'No Top Hoppers yet.';
      box.append(h, p);
    }
  }
  el(wrapId).classList.toggle('hidden', box.childElementCount === 0);
};

const showBoard = async (id: string, wrapId: string): Promise<LogResponse | null> => {
  const r = await loadLog();
  if (!r.ok || r.data.type !== 'log') return null;
  renderBoard(id, wrapId, r.data, undefined, id === 'result-board');
  // Desktop side column (CSS shows it only on wide screens).
  renderBoard('side-board', 'side', r.data, `${HOUSE_LABEL} still holds it.`);
  return r.data;
};

/** Shows or hides a stats cell (unknown values are hidden, never shown as a dash). */
const showCell = (id: string, on: boolean): void => {
  el(id).classList.toggle('hidden', !on);
};

/** Same player whether or not the name carries its "u/" prefix (the HUD label drops it). */
const sameName = (a: string, b: string): boolean => a.replace(/^u\//, '') === b.replace(/^u\//, '');

const num = (n: number): string => n.toLocaleString('en-US');
/** A long username shortened for the result title ("u/<name> held on" stays on the card). */
const titleName = (n: string): string => (n.length > 15 ? `${n.slice(0, 14)}…` : n);
const secs = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

/**
 * "Won by 1,307. You led from 31.4s." / "Lost by 40. You led for 4.1s." (total time ahead, left
 * out under a second). Null for a KO run that out-scored the rival. A loss with a `brag` leads with
 * it ("Best today! Lost by 40."); after an overflow the title already says it lost, so the brag
 * takes the "Lost by" slot and the line stays one line.
 */
const marginLine = (r: RunResult, brag: string | null = null): string | null => {
  const d = r.score - r.ghostScore;
  const margin = r.win ? `Won by ${num(d)}.` : d < 0 ? `Lost by ${num(-d)}.` : r.ko ? null : 'Tied.';
  // An overflow says where and when on the same line.
  const ko = r.ko && r.koT !== null ? `${r.koCol === null ? 'A column' : `Column ${r.koCol + 1}`} filled at ${secs(r.koT)}.` : null;
  if (brag && !r.win) return r.ko ? [brag, ko].filter((x) => x !== null).join(' ') : `${brag} ${margin ?? ''}`.trim();
  return [ko, margin].filter((x) => x !== null).join(' ') || null;
};

/** This device's past scores, for the loss card's first words (never sent anywhere). */
const RUNS_KEY = 'crate-rain-runs';
type RunsRecord = { best: number; day: number; dayBest: number; last: number | null };

const loadRuns = (): RunsRecord => {
  const empty: RunsRecord = { best: 0, day: -1, dayBest: 0, last: null };
  try {
    const v: unknown = JSON.parse(readStore(RUNS_KEY) ?? 'null');
    if (!v || typeof v !== 'object') return empty;
    const o = new Map<string, unknown>(Object.entries(v));
    const n = (k: string): number | null => {
      const x = o.get(k);
      return typeof x === 'number' && Number.isFinite(x) ? x : null;
    };
    return { best: n('best') ?? 0, day: n('day') ?? -1, dayBest: n('dayBest') ?? 0, last: n('last') };
  } catch {
    return empty;
  }
};

/**
 * A loss leads with the best true thing about the run (from this device's past scores and the run
 * itself): a new best, today's best, gain over the last run, a 3+ chain, or lasting the clock.
 * Records the run either way. Null when nothing is true (a KO with nothing better than before).
 */
const lossBrag = (r: RunResult, day: number, durationMs: number): string | null => {
  const prev = loadRuns();
  const today = prev.day === day ? prev.dayBest : 0;
  writeStore(RUNS_KEY, JSON.stringify({ best: Math.max(prev.best, r.score), day, dayBest: Math.max(today, r.score), last: r.score }));
  if (r.win) return null;
  if (prev.best > 0 && r.score > prev.best) return 'New best!';
  if (today > 0 && r.score > today) return 'Best today!';
  if (prev.last !== null && r.score > prev.last) return `+${num(r.score - prev.last)} from last run.`;
  if (r.maxChain >= 3) return `${r.maxChain} chain!`;
  return r.ko ? null : `Lasted all ${Math.round(durationMs / 1000)}s.`;
};

/** A percentile only means something in a big pool: below this many players the tile counts them. */
const PCT_MIN_PLAYERS = 50;

/**
 * Note under the rank: "of 12 players" in a small pool (and always for #1, never "top 1%" under "#1"),
 * "top 8%" once the pool is PCT_MIN_PLAYERS or more; null when the pool size is unknown.
 */
const rankNote = (rank: number, players: number): string | null => {
  if (players < rank || players <= 0) return null;
  if (rank === 1 || players < PCT_MIN_PLAYERS) return `of ${num(players)} players`;
  return `top ${Math.max(1, Math.ceil((rank / players) * 100))}%`;
};

/** Tomorrow's twist name for the last-run countdown line. */
let tomorrowName = '';

/** Streak nudge for the line under the result buttons (from the server reply; null for none). */
let nudge: string | null = null;

/** Score to beat on the next siege (null once you hold the throne). */
let target: number | null = null;

/** The signed-in player (plain name), so a holder racing their own run is not told they beat themselves. */
let me: string | null = null;
const isMe = (name: string): boolean => me !== null && sameName(name, me);

/** Last local result, so the server reply can refine the same card. */
let shown: { r: RunResult; houseScore: number | null; goal: DailyGoal; goalOk: boolean } | null = null;

const showLocalResult = (r: RunResult, knownHouse: number | null, goal: DailyGoal, brag: string | null): void => {
  const houseScore = r.ghostName === HOUSE_LABEL ? r.ghostScore : knownHouse;
  const goalOk = goalMet(goal, {
    score: r.score,
    maxChain: r.maxChain,
    chains3: chains3Of(r.timeline),
    dangerHit: r.dangerHit,
    bestCombo: r.bestCombo,
    // Older views do not measure these: never a goal they did not see.
    dangerMs: r.dangerMs ?? (r.dangerHit ? Infinity : 0),
    combos: r.combos ?? 0,
  });
  shown = { r, houseScore, goal, goalOk };
  nudge = null;
  // Its panes start closed on every result (an open list overflowed the card on phones).
  openPane(null, 'result');
  // A win is only over the rival raced until the server says the Golden Carrot moved (someone may
  // have set a higher score meanwhile): showServerResult upgrades it, carrot and all.
  const self = isMe(r.ghostName);
  el('result-title').textContent = r.ko
    ? 'Planter overflowed'
    : r.win
      ? self ? 'You beat your own run!' : `You beat ${titleName(r.ghostName)}!`
      : self ? 'Your record stands' : `${titleName(r.ghostName)} held on`;
  showCell('result-carrot', false);
  setText('share-preview', null);
  setText('result-sub', null);
  setText('result-margin', marginLine(r, brag));
  target = r.win ? null : r.ghostScore;
  el('r-score').textContent = r.score.toLocaleString('en-US');
  el('r-ghost-label').textContent = self ? 'Your record' : 'Their score';
  el('r-ghost-name').textContent = r.ghostName;
  el('r-ghost-name').title = r.ghostName;
  el('r-ghost').textContent = r.ghostScore.toLocaleString('en-US');
  el('r-chain').textContent = String(r.maxChain);
  // Always the same three tiles (best chain, rank, streak); a dash until the server fills one in.
  // The daily goal only when achieved, as one short line under the supporting line.
  setText('result-goal', goalOk ? `Goal done: ${goal.text}` : null);
  el('r-rank').textContent = '-';
  setText('r-rank-note', null);
  el('r-streak').textContent = '-';
  el('r-streak-title').textContent = '';
  setText('result-streak', null);
  setText('result-siege', null);
  el('result-tomorrow').classList.add('hidden');
  setText('result-server', null);
  setText('result-msg', null);
  el('result-log-pill').classList.add('hidden');
  el('result').classList.remove('hidden');
};

/**
 * Streak on the result card, never framed as a loss: a restarted streak reads "Best streak 5.
 * New streak: Day 1." in place of the cell; a live one shows its day and title (3 / 7 / 14 days).
 */
const showStreak = (streak: number, best: number): void => {
  const restarted = streak === 1 && best > 1;
  setText('result-streak', null);
  el('r-streak').textContent = streak > 0 ? streakText(streak) : '-';
  el('r-streak-title').textContent = restarted ? `best ${best}` : (streakTitle(streak) ?? '');
};

/** After the last ranked siege of the day: tomorrow's twist, when the board turns, and the throne now. */
const showTomorrow = (day: number, holder: string, score: number, took: boolean, faced: boolean): void => {
  const info = TWIST_INFO[twistForDay(day + 1).id];
  el('t-done').textContent = `All ${MAX_PLAYS_PER_DAY} runs used today.`;
  tomorrowName = info.name;
  // The rival you just faced is already on the card: no second mention.
  setText('t-throne', took ? `You hold the Golden Carrot: ${num(score)}` : faced ? null : `${holder} holds the Golden Carrot: ${num(score)}`);
  el('result-tomorrow').classList.remove('hidden');
};

const showServerResult = (s: SubmitResponse, day: number): void => {
  const holder = displayName(s.champion.username);
  target = s.result === 'took_throne' ? null : s.throneScore;
  nudge = streakNudge(s.streak);
  showCell('result-carrot', s.result === 'took_throne');
  if (s.result === 'took_throne') {
    // Only a confirmed take (never a practice run or an unconfirmed win): the signature sound, muted with the rest.
    sfx.goldenCarrot();
    // Beating your own run as the holder raises your record; it takes nothing from anyone.
    const self = shown !== null && isMe(shown.r.ghostName);
    el('result-title').textContent = self ? 'New record!' : 'You took the Golden Carrot!';
    // The throne holder's run is the ghost every later siege today races (run/start).
    setText('result-margin', self && shown ? `You beat your own run by ${num(shown.r.score - shown.r.ghostScore)}.` : 'Everyone now races your run.');
  } else if (s.result === 'defended') {
    // A knock-out keeps its own title: the server only says the throne held, not how the run ended.
    if (!shown?.r.ko) el('result-title').textContent = isMe(s.champion.username) ? 'Your record stands' : `${titleName(holder)} held on`;
    if (s.beatOpponent)
      setText('result-margin', `Won, but ${holder} got ${num(s.throneScore)} first.`);
  }
  // Rank only from the server's reply, and only a real place (an older or partial reply omits it).
  const rank = typeof s.rank === 'number' && Number.isSafeInteger(s.rank) && s.rank > 0 ? s.rank : null;
  el('r-rank').textContent = rank === null ? '-' : `#${rank}`;
  setText('r-rank-note', rank === null ? null : rankNote(rank, s.playersToday ?? 0));
  showStreak(s.streak, s.bestStreak);
  // Optional field (older servers omit it): only a real positive count gets a line.
  const n = s.siegeNumber;
  // The run-count milestone lives with the Carrot Log, not on the card.
  void n;
  setText('result-siege', null);
  const out = s.playsLeft <= 0;
  // After taking it the sub line already says you hold it; naming yourself again only confuses.
  // The holder only when it is news: not you (the sub line says so) and not the rival you just faced.
  const facedHolder = shown !== null && sameName(holder, shown.r.ghostName) && s.throneScore === shown.r.ghostScore;
  setText('result-server', out || s.result === 'took_throne' || facedHolder ? null : `${holder} holds the Golden Carrot: ${num(s.throneScore)}`);
  if (out) showTomorrow(day, holder, s.throneScore, s.result === 'took_throne', facedHolder);
};

/**
 * Shows a Reddit-hosted Snoovatar in `img`, revealing `wrap` only once it has actually loaded, so
 * a blocked or broken image never leaves an empty frame.
 */
const showAvatar = (img: HTMLImageElement, wrap: HTMLElement, url: string | null): void => {
  if (url && img.src === url && img.complete && img.naturalWidth > 0) {
    wrap.classList.remove('hidden');
    return;
  }
  wrap.classList.add('hidden');
  img.onload = url ? () => wrap.classList.remove('hidden') : null;
  if (url) img.src = url;
  else img.removeAttribute('src');
};

const showStartInfo = (today: Today): void => {
  // "u/name holds the Golden Carrot: 850" with their Snoovatar (an initial until it loads, or
  // when there is none). Name and phrase are separate no-wrap pieces, so a line break only falls
  // between them (never inside "the Golden Carrot").
  const house = today.ghostName === HOUSE_LABEL;
  // The holder sees their own score to beat, not their own name.
  const self = today.username !== null && today.ghostUser === today.username;
  el('s-champ').textContent = self ? 'Beat your own' : house ? 'Bramble' : today.ghostName;
  el('s-champ-what').textContent = self ? 'record:' : 'holds the Golden Carrot:';
  el('s-champ').title = today.ghostName;
  el('s-champ-score').textContent = num(today.ghost.final.score);
  const initial = el('s-champ-initial');
  initial.textContent = today.ghostName.replace(/^u\//, '').charAt(0).toUpperCase();
  initial.classList.toggle('hidden', house || self);
  const avatar = el('s-champ-avatar');
  if (avatar instanceof HTMLImageElement) {
    const url = house || self ? null : today.ghostAvatar;
    showAvatar(avatar, avatar, url);
    if (url && !avatar.classList.contains('hidden')) initial.classList.add('hidden');
    else if (url)
      avatar.onload = () => {
        avatar.classList.remove('hidden');
        initial.classList.add('hidden');
      };
  }
  setText('start-from', null);
  el('s-total').textContent = today.total.toLocaleString('en-US');
  showCell('s-total-cell', today.online);
  el('s-streak').textContent = String(today.streak);
  showCell('s-streak-cell', today.online && today.streak > 0);
  el('s-best').textContent = today.bestStreak > today.streak ? ` (best ${today.bestStreak})` : '';
  el('start-goal').textContent = `Goal: ${dailyGoal(today.day).text}`;
  setText(
    'start-yesterday',
    today.yesterday
      ? `Yesterday: ${displayName(today.yesterday.username)}, ${today.yesterday.score.toLocaleString('en-US')}`
      : null
  );
  el('credit').textContent = `by u/${CREATOR}`;
};

/**
 * Collapsed rows on the start sheet and the result card: pill buttons that each open the pane right
 * after them (one at a time per card; all closed by default). The start sheet is anchored to the
 * bottom, so a pane grows it upward and scrolls inside it.
 */
type PillCard = 'start' | 'result';
const pills = (card: PillCard): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>(`#${card} .pill`)];
const openPane = (paneId: string | null, card: PillCard = 'start'): void => {
  for (const pill of pills(card)) {
    const id = pill.getAttribute('aria-controls');
    const on = id !== null && id === paneId;
    pill.setAttribute('aria-expanded', String(on));
    if (id) el(id).classList.toggle('hidden', !on);
  }
  el(card).classList.toggle('pane-open', paneId !== null);
};

/** Load the bundled faces before Phaser draws its first text; on timeout continue with the fallback. */
const loadFonts = async (): Promise<void> => {
  const loads = Promise.all([
    document.fonts.load('600 20px Fredoka'),
    document.fonts.load('700 20px Fredoka'),
  ]).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 300));
  try {
    await Promise.race([loads, timeout]);
  } catch {
    /* fallback font */
  }
};

/** WebGL at all (the garden needs it); the probe context is released right away. */
const hasWebGL = (): boolean => {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};

const boot = async (): Promise<void> => {
  let today = (await Promise.all([loadToday(), loadFonts()]))[0];
  /** Today's house ghost score, when the house still held the throne at load. */
  let todayHouse: number | null = null;

  /** The play surface (the garden); null while it loads, and after it failed (WebGL card up). */
  let view: PlayView | null = null;

  const startBtn = button('start-btn');
  const againBtn = button('again-btn');
  const nextSiege = el('next-siege');
  const shareBtn = button('share-btn');
  const joinBtn = button('join-btn');
  const retryBtn = button('retry-btn');
  const discussBtn = button('discuss-btn');
  const retryConnBtn = button('retry-conn-btn');
  const resumeBtn = button('resume-btn');
  const pauseEl = el('pause');
  let ready = false;
  let busy = false;
  let runId: string | null = null;
  /** Finished run the server has not confirmed yet; kept so a failed submit can be retried. */
  let pending: { id: string; result: RunResult; ghost: Timeline | null } | null = null;
  /** The rival timeline of the ranked run in progress (for the comment preview's comeback words). */
  let runGhost: Timeline | null = null;
  /** The newest holder's run this session knows (the last ranked rival, or your own run once you take it): practice races it. */
  let practiceOpp: RunOpponent | null = null;
  const sharePreview = el('share-preview');
  /** The comment text the post button sends, quoted under it (null hides the line). */
  const showPreview = (text: string | null): void => setText('share-preview', text === null ? null : `“${text}”`);
  /** Last run the server recorded: the one "Share to Garden Gossip" posts. */
  let sharedRunId: string | null = null;
  let playsLeft = today.playsLeft;
  let subscribed = today.subscribed;
  let countdown: number | undefined;
  /** Nonce of the start attempt in flight; kept when the response was lost so a retry is free. */
  let startNonce: string | null = null;
  /** Ranked play needs the server and a logged-in Reddit user; otherwise runs are unranked practice. */
  const ranked = (): boolean => today.online && today.username !== null;
  /** A ranked player with no runs left: runs are practice (nothing is sent, nothing is shared). */
  const outOfRuns = (): boolean => ranked() && playsLeft <= 0;
  /** The run in progress (or last finished) was practice after the day's ranked runs. */
  let practice = false;

  /**
   * Background music follows the cards: menu under the start sheet (and its attract loop), run,
   * sundown, result. The pause card silences it ('off') and resume brings back the scene it had.
   * It only starts on a user gesture and shares the Sound button's mute (music.ts / audio.ts).
   */
  let musicScene: MusicScene = 'menu';
  const music = (scene: MusicScene): void => {
    musicScene = scene;
    setMusicScene(scene);
  };

  const updateStart = (): void => {
    startBtn.disabled = !ready;
    startBtn.textContent = !ready && webglCard === null
      ? 'Loading...'
      : outOfRuns()
      ? 'Practice (unranked)'
      : ranked()
      ? `Start hopping (${playsLeft} left)`
      : today.online
        ? 'Play unranked'
        : 'Start hopping';
  };

  const updateAgain = (): void => {
    const out = outOfRuns();
    againBtn.disabled = busy || pending !== null;
    // Out of runs the button replays as practice; the countdown stays in the tomorrow block.
    if (out) againBtn.textContent = 'Practice again';
    // Out of runs: the countdown is part of the tomorrow block's second line.
    nextSiege.classList.add('hidden');
    // One line under the buttons: the streak nudge when there is one, else tomorrow's twist (the
    // last run already counts down to it in the tomorrow block).
    setText('result-next', out ? nudge : (nudge ?? `Tomorrow: ${TWIST_INFO[twistForDay(today.day + 1).id].name}`));
    if (!out) {
      window.clearInterval(countdown);
      countdown = undefined;
      // The score to beat is in the score row already.
      againBtn.textContent = ranked() ? `Hop again, ${playsLeft} left` : today.online ? 'Play unranked again' : 'Play again';
      return;
    }
    const tick = (): void => {
      // An idle, exhausted result card that crosses UTC midnight moves on to today's board.
      // Never under a practice run in progress.
      if (Math.floor(Date.now() / DAY_MS) !== today.day && pending === null && !busy && !el('result').classList.contains('hidden')) {
        void switchToToday();
        return;
      }
      el('t-next').textContent = `Tomorrow: ${tomorrowName} in ${formatCountdown(msUntilNextUtcDay(Date.now()))}`;
    };
    tick();
    countdown ??= window.setInterval(tick, 1000);
  };

  const updateSocial = (): void => {
    const canAct = today.online && today.username !== null;
    shareBtn.classList.toggle('hidden', !canAct || sharedRunId === null);
    // One clear next step: after a loss with runs left, hopping again leads; after a win or the last
    // run, sharing it does (until it is shared, or when there is nothing to share).
    const lastRun = ranked() && playsLeft <= 0;
    const sharePrimary = canAct && sharedRunId !== null && !shareBtn.disabled && (target === null || lastRun);
    shareBtn.classList.toggle('btn-alt', !sharePrimary);
    againBtn.classList.toggle('btn-alt', sharePrimary);
    if (sharePrimary) againBtn.before(shareBtn);
    else el('result-actions').prepend(shareBtn);
    shareBtn.after(sharePreview);
    if (shareBtn.classList.contains('hidden')) sharePreview.classList.add('hidden');
    else sharePreview.classList.toggle('hidden', !sharePreview.textContent);
    // Only after a win or the last run (never between the buttons and the pills on a loss).
    joinBtn.classList.toggle('hidden', !canAct || subscribed || today.subreddit === null || !(target === null || lastRun));
    if (today.subreddit)
      joinBtn.textContent = `Join r/${today.subreddit}`;
    discussBtn.classList.toggle('hidden', !today.online || !today.threadUrl);
  };

  const onDiscuss = (): void => {
    if (!today.threadUrl) return;
    try {
      navigateTo(today.threadUrl);
    } catch (err) {
      console.error('Could not open Garden Gossip:', err);
    }
  };

  const onShare = async (e: Event): Promise<void> => {
    const id = sharedRunId;
    if (!id || shareBtn.disabled) return;
    shareBtn.disabled = true;
    // Ask Reddit for comment-as-you consent if needed (experimental; older clients just say yes).
    const allowed = await canRunAsUser(e).catch(() => true);
    if (!allowed) {
      shareBtn.disabled = false;
      setText('result-msg', 'Posting needs comment permission.');
      return;
    }
    shareBtn.textContent = 'Posting…';
    const r = await shareRun(id);
    if (r.ok && r.data.type === 'share') {
      shareBtn.textContent = 'Posted';
      // The posted text, when the reply carries it (else the preview already matches it).
      if (typeof r.data.text === 'string' && r.data.text) showPreview(r.data.text);
      showToast('Posted to comments');
      updateSocial();
      return;
    }
    if (r.ok || r.error?.code !== 'conflict') shareBtn.disabled = false;
    shareBtn.textContent = 'Post to comments';
    setText(
      'result-msg',
      r.ok ? 'Could not post.' : (r.error?.message ?? 'Could not post.')
    );
  };

  const onJoin = async (): Promise<void> => {
    if (joinBtn.disabled) return;
    joinBtn.disabled = true;
    const r = await subscribe();
    joinBtn.disabled = false;
    // Only a confirmed join hides the button; on failure it stays so the player can retry.
    if (r.ok) {
      subscribed = true;
      showToast(`Welcome to r/${today.subreddit ?? ''}!`);
    } else setText('result-msg', r.error?.message ?? 'Could not join right now.');
    updateSocial();
  };

  const run = async (overlay: 'start' | 'result'): Promise<void> => {
    if (!ready || busy) return;
    unlockAudio();
    autoPauses = 0;
    const btn = overlay === 'start' ? startBtn : againBtn;
    const msgId = overlay === 'start' ? 'start-msg' : 'result-msg';
    practice = outOfRuns();
    if (!ranked() || practice) {
      // A start card left open past UTC midnight shows the new day (and its ranked runs) first.
      if (Math.floor(Date.now() / DAY_MS) !== today.day) {
        const d = today.day;
        await switchToToday();
        if (today.day !== d) return;
      }
      // Offline, logged out, or out of ranked runs: unranked practice on the loaded board and ghost.
      // Practice never posts: the last ranked run's share button goes with it.
      if (practice) sharedRunId = null;
      el(overlay).classList.add('hidden');
      view?.startRun(practiceOpp ?? undefined);
      syncAttract();
      if (view) music('run');
      return;
    }
    busy = true;
    btn.disabled = true;
    setText(msgId, null);
    startNonce ??= newNonce();
    const r = await startRun(today.day, startNonce);
    busy = false;
    // Only a lost response keeps the nonce: retrying it then replays that start instead of paying twice.
    if (r.ok || r.error) startNonce = null;
    if (!r.ok) {
      if (r.error?.code === 'stale_day') {
        btn.disabled = false;
        setText(msgId, NEW_DAY_MSG);
        await switchToToday();
        return;
      }
      if (r.error?.code === 'no_plays') {
        playsLeft = 0;
        setText(msgId, NO_PLAYS_MSG);
        if (overlay === 'start') updateStart();
      } else {
        setText(
          msgId,
          r.error?.message ?? 'Could not reach the garden. Try again.'
        );
        btn.disabled = false;
      }
      if (overlay === 'result') updateAgain();
      return;
    }
    runId = r.data.runId;
    runGhost = r.data.opponent;
    playsLeft = r.data.playsLeft;
    sharedRunId = null;
    const opp: RunOpponent = {
      ghost: r.data.opponent,
      ghostName: r.data.opponentName === HOUSE_NAME ? HOUSE_LABEL : r.data.opponentName,
    };
    btn.disabled = false;
    if (!view) {
      // The view failed while the start was in flight: the server already counted this play.
      runId = null;
      failView(lastFail, null, true);
      return;
    }
    practiceOpp = opp;
    el(overlay).classList.add('hidden');
    view.startRun(opp);
    syncAttract();
    music('run');
  };

  const onRunEnd = async (result: RunResult): Promise<void> => {
    music('result');
    showLocalResult(result, todayHouse, dailyGoal(today.day), lossBrag(result, today.day, today.rules.durationMs));
    shareBtn.disabled = false;
    shareBtn.textContent = 'Post to comments';
    updateSocial();
    if (!ranked() || !runId) {
      if (practice) {
        setText('result-sub', 'Practice. Not ranked.');
        // The day's runs are used: the countdown to tomorrow's stays up.
        el('t-done').textContent = `All ${MAX_PLAYS_PER_DAY} runs used today.`;
        tomorrowName = TWIST_INFO[twistForDay(today.day + 1).id].name;
        setText('t-throne', null);
        el('result-tomorrow').classList.remove('hidden');
      } else if (today.online) setText('result-server', 'Unranked run.');
      updateAgain();
      return;
    }
    pending = { id: runId, result, ghost: runGhost };
    runId = null;
    await submitPending();
  };

  /** Sends the pending run; it is only dropped once the server has it (or rejects it for good). */
  const submitPending = async (): Promise<void> => {
    const p = pending;
    if (!p || busy) return;
    busy = true;
    retryBtn.classList.add('hidden');
    updateAgain();
    setText('result-msg', 'Sending…');
    const r = await submitRun(p.id, p.result.timeline, shown?.r === p.result && shown.goalOk);
    busy = false;
    if (r.ok && r.data.type === 'submit') {
      pending = null;
      playsLeft = r.data.playsLeft;
      sharedRunId = p.id;
      if (r.data.result === 'took_throne' && me !== null) practiceOpp = { ghost: p.result.timeline, ghostName: `u/${me}` };
      showServerResult(r.data, today.day);
      // The same words the server posts (shared/social.ts shareText, from the recorded result); the
      // server's own text replaces it once posted.
      const rival = shareRival(r.data.result, { name: p.result.ghostName, score: p.result.ghostScore }, r.data.prev);
      showPreview(
        shareText({
          dayIndex: today.day,
          score: p.result.score,
          result: r.data.result,
          opponent: rival,
          endT: p.result.timeline.final.endT,
          streak: r.data.streak,
          comeback: p.ghost ? comebackOf(p.result.timeline, p.ghost, today.rules) : null,
          self: isMe(rival.name),
        })
      );
      setText('result-msg', null);
      updateSocial();
      void showBoard('result-board', 'result-log-pill');
    } else if (!r.ok && r.error?.code === 'conflict') {
      // An earlier attempt is still being recorded (a finished one replays its result with 200):
      // keep the run so Retry fetches the real outcome.
      setText('result-msg', 'Still saving. Retry in a moment.');
      retryBtn.classList.remove('hidden');
    } else if (
      !r.ok &&
      r.error &&
      ['invalid_run', 'not_found', 'unauthenticated'].includes(r.error.code)
    ) {
      pending = null;
      setText('result-msg', r.error.message);
    } else {
      // Network failure / server hiccup: keep the run and offer a retry of the same payload.
      setText('result-msg', null);
      retryBtn.classList.remove('hidden');
    }
    updateAgain();
  };

  // ---------------------------------------------------------------- auto-pause

  let pauseState: 'none' | 'paused' | 'counting' = 'none';
  /** Auto-pauses used this run; after MAX_AUTO_PAUSES, hiding the tab no longer stops the clock. */
  const MAX_AUTO_PAUSES = 3;
  let autoPauses = 0;
  let countTimer: number | undefined;

  /** Freezes the clock and hides the board behind an opaque card (no-op outside a live run). */
  const pause = (): void => {
    if (pauseState === 'none') {
      if (autoPauses >= MAX_AUTO_PAUSES || !view?.pauseRun()) return;
      autoPauses++;
      el('pause-title').textContent = 'Paused';
      setText('pause-sub', autoPauses === MAX_AUTO_PAUSES ? 'Last auto-pause this run.' : `Auto-pause ${autoPauses} of ${MAX_AUTO_PAUSES}.`);
    }
    window.clearInterval(countTimer);
    countTimer = undefined;
    pauseState = 'paused';
    setMusicScene('off');
    pauseEl.classList.remove('counting', 'hidden');
    if (!document.hidden) resumeBtn.focus();
  };

  /** "Tap to resume": a short 3-2-1 (board still hidden), then the clock restarts. */
  const resume = (): void => {
    if (pauseState !== 'paused' || document.hidden) return;
    unlockAudio();
    pauseState = 'counting';
    let n = 3;
    pauseEl.dataset.count = String(n);
    pauseEl.classList.add('counting');
    countTimer = window.setInterval(() => {
      n -= 1;
      if (n > 0) {
        pauseEl.dataset.count = String(n);
        return;
      }
      window.clearInterval(countTimer);
      countTimer = undefined;
      pauseState = 'none';
      pauseEl.classList.add('hidden');
      pauseEl.classList.remove('counting');
      view?.resumeRun();
      setMusicScene(musicScene);
    }, 700);
  };

  // ---------------------------------------------------------------- today / reconnect

  /** Fills the start card from `today` (first load, and again after a successful reconnect). */
  const applyToday = (): void => {
    const info = TWIST_INFO[today.twistId];
    me = today.username;
    practiceOpp = null;
    el('twist-chip').textContent = info.name;
    el('twist-rule').textContent = info.blurb;
    el('start-day').textContent = `Day ${today.dayNumber}`;
    showStartInfo(today);
    todayHouse = today.houseScore;
    playsLeft = today.playsLeft;
    subscribed = today.subscribed;
    el('practice').classList.toggle('hidden', today.online);
    el('unranked').classList.toggle('hidden', !today.online || today.username !== null);
    el('app').classList.toggle('offline', !today.online);
    // Desktop side column: offline there is no log, so collapse the empty panel.
    if (!today.online) renderBoard('side-board', 'side', { type: 'log', day: '', log: [], leaderboard: [], hall: [] });
    setText('start-msg', ranked() && playsLeft <= 0 ? NO_PLAYS_MSG : null);
    openPane(null);
    if (!today.online) el('start-log').classList.add('hidden');
    if (today.online) {
      const champ = today.ghostName;
      void showBoard('start-board', 'start-log').then((log) => {
        // Out of runs: the sheet has nothing to start, so the day's Carrot Log opens instead.
        if (ranked() && playsLeft <= 0 && !el('start-log').classList.contains('hidden') && !el('start').classList.contains('hidden'))
          openPane('pane-log');
        // Who the champion took the throne from (newest log entry, when it is theirs).
        const last = log?.log[0];
        if (today.ghostName === champ && last && displayName(last.user) === champ && last.user !== last.prev)
          setText('start-from', `${champ} took it from ${displayName(last.prev)}.`);
      });
    }
    updateStart();
    updateAgain();
    updateSocial();
  };

  const onRetryConnection = async (): Promise<void> => {
    if (retryConnBtn.disabled) return;
    retryConnBtn.disabled = true;
    retryConnBtn.textContent = 'Connecting…';
    const next = await loadToday();
    retryConnBtn.disabled = false;
    retryConnBtn.textContent = 'Retry';
    if (!next.online) {
      setText('start-msg', 'Still offline.');
      return;
    }
    // Only swap days from the idle start card, never under a practice run.
    if (el('start').classList.contains('hidden')) return;
    today = next;
    ready = false;
    applyToday();
    view?.restart(today);
    syncAttract();
  };

  /**
   * Loads the new UTC day and puts its start card up (idle cards only: a stale start was refused
   * by the server, or an exhausted result card crossed midnight). Retries at most every 30 s.
   */
  let lastSwitch = 0;
  const switchToToday = async (): Promise<void> => {
    if (Date.now() - lastSwitch < 30_000) return;
    lastSwitch = Date.now();
    const next = await loadToday();
    if (!next.online || next.day === today.day || pending !== null) return;
    today = next;
    ready = false;
    sharedRunId = null;
    el('result').classList.add('hidden');
    el('start').classList.remove('hidden');
    applyToday();
    setText('start-msg', NEW_DAY_MSG);
    view?.restart(today);
    syncAttract();
  };

  /** How long the garden chunk may take to load before the WebGL card shows. */
  const importMs = 10_000;

  const host: PlayHost = {
    onReady: () => {
      ready = true;
      updateStart();
    },
    onRunEnd: (result) => void onRunEnd(result),
    onSundown: () => music('sundown'),
    onBlur: () => pause(),
    onFail: (reason, run) => failView(reason, run),
  };

  const container = el('game-container');

  /**
   * The garden cannot run here (no WebGL, chunk failed or stalled, frame error, context lost). No
   * other game takes over: a card says so and offers a retry. A ranked run in progress is
   * discarded (its timeline is never submitted), but the server already counted its start.
   */
  let webglCard: HTMLElement | null = null;
  let lastFail: FailReason = 'error';
  const failView = (reason: FailReason, run: RunOpponent | null, spentPlay = false): void => {
    if (!spentPlay) console.warn(`Garden view unavailable (${reason}).`);
    lastFail = reason;
    stopMusic();
    // The start sheet's music comes back with the next working view.
    sheetUp = false;
    const old = view;
    view = null;
    try {
      old?.destroy();
    } catch (err) {
      console.warn('Garden view teardown:', err);
    }
    container.replaceChildren();
    ready = false;
    const lostRanked = spentPlay || (run !== null && runId !== null);
    if (run !== null || spentPlay) {
      // The run is gone: back to the start card (pause card down, nothing to submit).
      runId = null;
      window.clearInterval(countTimer);
      countTimer = undefined;
      pauseState = 'none';
      pauseEl.classList.add('hidden');
      pauseEl.classList.remove('counting');
      el('result').classList.add('hidden');
      el('start').classList.remove('hidden');
    }
    updateStart();
    webglCard?.remove();
    const card = document.createElement('section');
    card.className = 'overlay webgl-card';
    card.setAttribute('role', 'alert');
    const inner = document.createElement('div');
    inner.className = 'card';
    const h = document.createElement('h1');
    const noWebgl = reason === 'no-webgl' || reason === 'import-failed' || reason === 'context-failed';
    h.textContent = noWebgl ? 'This game needs WebGL.' : 'The graphics stopped.';
    inner.append(h);
    // One sentence: a lost ranked run matters more than browser advice.
    const sub = lostRanked ? "That run used one of today's 3." : noWebgl ? 'Try another browser.' : null;
    if (sub) {
      const p = document.createElement('p');
      p.className = 'sub';
      p.textContent = sub;
      inner.append(p);
    }
    const retry = document.createElement('button');
    retry.className = 'btn';
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => {
      card.remove();
      webglCard = null;
      void loadView();
    });
    inner.append(retry);
    card.append(inner);
    el('app').append(card);
    webglCard = card;
    updateStart();
    retry.focus();
  };

  // ---------------------------------------------------------------- start sheet + attract loop

  const startEl = el('start');
  const startCard = el('start-card');
  /**
   * Start sheet up: the garden plays its attract loop behind it and frames the planter above the
   * sheet (bottom sheet) or beside it (wide panel, CSS --reserve: 0). The reserve is measured with
   * every pane closed, so opening "How to play" does not move the camera.
   */
  let sheetReserve = 0;
  let sheetUp = false;
  const syncAttract = (): void => {
    const up = !startEl.classList.contains('hidden') && webglCard === null;
    if (up && !sheetUp) music('menu');
    sheetUp = up;
    if (up && !startEl.classList.contains('pane-open')) {
      const bottomSheet = getComputedStyle(startEl).getPropertyValue('--reserve').trim() !== '0';
      // Layout offsets, not client rects: the sheet's slide-in transform must not shrink the reserve.
      sheetReserve = bottomSheet ? Math.max(0, startEl.clientHeight - startCard.offsetTop + 6) : 0;
    }
    view?.setAttract?.(up, up ? sheetReserve : 0);
  };
  const sheetRo = typeof ResizeObserver === 'function' ? new ResizeObserver(() => syncAttract()) : null;
  sheetRo?.observe(startCard);

  const loadView = async (): Promise<void> => {
    if (!hasWebGL()) {
      failView('no-webgl', null);
      return;
    }
    let factory: PlayViewFactory;
    try {
      // A stalled chunk request must not leave the start button disabled: give up after a while.
      let timer = 0;
      const stalled = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`garden chunk still loading after ${importMs} ms`)), importMs);
      });
      try {
        factory = (await Promise.race([import('./gardenview.ts'), stalled])).createGardenView;
      } finally {
        window.clearTimeout(timer);
      }
    } catch (err) {
      console.warn('Garden view failed to load:', err);
      failView('import-failed', null);
      return;
    }
    if (view || webglCard) return;
    try {
      view = factory(container, today, host);
      el('app').dataset.view = 'garden';
      syncAttract();
    } catch (err) {
      console.warn('Garden view could not start:', err);
      failView('context-failed', null);
    }
  };

  retryBtn.addEventListener('click', () => void submitPending());
  discussBtn.addEventListener('click', onDiscuss);
  retryConnBtn.addEventListener('click', () => void onRetryConnection());
  resumeBtn.addEventListener('click', resume);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  startBtn.addEventListener('click', () => void run('start'));
  for (const card of ['start', 'result'] as const) {
    for (const pill of pills(card))
      pill.addEventListener('click', () => {
        const id = pill.getAttribute('aria-controls');
        openPane(pill.getAttribute('aria-expanded') === 'true' ? null : id, card);
      });
    // Escape closes the open pane and puts focus back on its pill.
    el(card).addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = pills(card).find((p) => p.getAttribute('aria-expanded') === 'true');
      if (!open) return;
      e.preventDefault();
      openPane(null, card);
      open.focus();
    });
  }
  againBtn.addEventListener('click', () => void run('result'));
  shareBtn.addEventListener('click', (e) => void onShare(e));
  joinBtn.addEventListener('click', () => void onJoin());
  button('signin-btn').addEventListener('click', () => {
    try {
      showLoginPrompt();
    } catch (err) {
      console.error('Could not open the login prompt:', err);
    }
  });
  // "Back to feed" only makes sense in the real expanded webview, not offline/local preview.
  let expanded: boolean;
  try {
    expanded = getWebViewMode() === 'expanded';
  } catch {
    expanded = false;
  }
  for (const id of ['feed-btn-start', 'feed-btn-result']) {
    const btn = el(id);
    btn.classList.toggle('hidden', !expanded);
    btn.addEventListener('click', (e) => {
      try {
        exitExpandedMode(e);
      } catch (err) {
        console.error('Could not exit expanded mode:', err);
      }
    });
  }
  applyToday();

  // Which cards are up, mirrored as classes on #app so the CSS needs no :has() (iOS 15, Chrome < 105).
  const app = el('app');
  const resultCard = el('result');
  const mirrorCards = (): void => {
    app.classList.toggle('result-up', !resultCard.classList.contains('hidden'));
    app.classList.toggle('start-up', !startEl.classList.contains('hidden'));
  };
  const cardWatch = new MutationObserver(mirrorCards);
  for (const card of [startEl, resultCard]) cardWatch.observe(card, { attributes: true, attributeFilter: ['class'] });
  mirrorCards();

  void loadView();

  // Rotation / window resize / Reddit expanded-mode changes: re-lay out once the size settles.
  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      view?.relayout();
      syncAttract();
    }, 200);
  });
};

document.addEventListener('DOMContentLoaded', () => {
  void boot();
});
