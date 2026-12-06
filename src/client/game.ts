import * as Phaser from 'phaser';
import {
  canRunAsUser,
  exitExpandedMode,
  getWebViewMode,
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
import { unlockAudio } from './audio';
import {
  Play,
  RUN_END,
  RUN_START,
  SCENE_READY,
  type RunOpponent,
  type RunResult,
} from './scenes/Play';
import {
  CREATOR,
  HOUSE_NAME,
  type LogResponse,
  type SubmitResponse,
} from '../shared/api';
import { formatCountdown, msUntilNextUtcDay } from '../shared/social';

const NO_PLAYS_MSG = 'No sieges left today — come back tomorrow';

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
  name === HOUSE_NAME ? name : `u/${name}`;

const streakText = (n: number): string => (n > 0 ? `🔥 ${n}` : '0');

/** Renders the Throne Log + top-10 leaderboard into a .board container (textContent only: names are user data). */
const renderBoard = (id: string, data: LogResponse): void => {
  const box = el(id);
  box.replaceChildren();
  const section = (title: string, tag: 'ul' | 'ol', lines: string[]) => {
    if (lines.length === 0) return;
    const h = document.createElement('h2');
    h.textContent = title;
    const list = document.createElement(tag);
    for (const line of lines) {
      const li = document.createElement('li');
      li.textContent = line;
      list.append(li);
    }
    box.append(h, list);
  };
  section(
    'Throne Log',
    'ul',
    data.log
      .slice(0, 5)
      .map(
        (e) =>
          `👑 ${displayName(e.user)} dethroned ${displayName(e.prev)} — ${e.score}`
      )
  );
  section(
    "Today's best",
    'ol',
    data.leaderboard.map((e) => `${displayName(e.username)} — ${e.score}`)
  );
  el('result-log').classList.toggle('hidden', box.childElementCount === 0);
};

const showBoard = async (): Promise<void> => {
  const r = await loadLog();
  if (r.ok && r.data.type === 'log') renderBoard('result-board', r.data);
};

/** Shows or hides a stats cell (unknown values are hidden, never shown as a dash). */
const showCell = (id: string, on: boolean): void => {
  el(id).classList.toggle('hidden', !on);
};

const pts = (n: number): string => `${n.toLocaleString('en-US')} pt${n === 1 ? '' : 's'}`;

type Progress = {
  score: number;
  ko: boolean;
  /** House ghost score when known to the client (it was today's or this run's opponent). */
  houseScore: number | null;
  rank: number | null;
  players: number | null;
  /** Throne to compare against; null when there is nothing to chase (you took it). */
  champ: { name: string; score: number } | null;
};

/** The single best consolation/progress line a run earned (null if none applies). */
const progressLine = (p: Progress): string | null => {
  if (!p.ko && p.houseScore !== null && p.score > p.houseScore) return 'Beat the House ✓';
  if (p.rank !== null && p.players) {
    const pct = Math.max(1, Math.ceil((p.rank / p.players) * 100));
    if (pct <= 50) return `Top ${pct}% today`;
  }
  if (p.champ && p.score <= p.champ.score) return `${pts(p.champ.score - p.score + 1)} short of ${p.champ.name}`;
  return null;
};

/** Last local result, so the server reply can refine the same card. */
let shown: { r: RunResult; houseScore: number | null } | null = null;

const showLocalResult = (r: RunResult, knownHouse: number | null): void => {
  const houseScore = r.ghostName === HOUSE_NAME ? r.ghostScore : knownHouse;
  shown = { r, houseScore };
  el('result-title').textContent = r.ko
    ? 'Knocked out'
    : r.win
      ? 'You took the throne!'
      : 'The champion holds';
  setText(
    'result-sub',
    r.ko && r.koT !== null
      ? `${r.koCol === null ? 'A column' : `Column ${r.koCol + 1}`} reached the top at ${(r.koT / 1000).toFixed(1)}s`
      : null
  );
  el('r-score').textContent = r.score.toLocaleString('en-US');
  el('r-ghost-name').textContent = r.ghostName;
  el('r-ghost').textContent = r.ghostScore.toLocaleString('en-US');
  el('r-chain').textContent = String(r.maxChain);
  el('r-blocked').textContent = String(r.stonesBlocked);
  showCell('r-rank-cell', false);
  showCell('r-streak-cell', false);
  setText(
    'result-progress',
    progressLine({
      score: r.score,
      ko: r.ko,
      houseScore,
      rank: null,
      players: null,
      champ: r.win ? null : { name: r.ghostName, score: r.ghostScore },
    })
  );
  setText('result-server', null);
  setText('result-msg', null);
  el('result-log').classList.add('hidden');
  el('result').classList.remove('hidden');
};

const showServerResult = (s: SubmitResponse): void => {
  const holder = displayName(s.champion.username);
  if (s.result === 'took_throne') {
    el('result-title').textContent = 'You took the throne!';
  } else if (s.result === 'defended') {
    el('result-title').textContent = 'The champion holds';
    if (s.beatOpponent)
      setText('result-sub', `You won your duel, but ${holder} took the throne first with ${s.throneScore.toLocaleString('en-US')}.`);
  }
  el('r-rank').textContent = s.rank === null ? '' : `#${s.rank}`;
  showCell('r-rank-cell', s.rank !== null);
  el('r-streak').textContent = streakText(s.streak);
  showCell('r-streak-cell', s.streak > 0);
  if (shown) {
    setText(
      'result-progress',
      progressLine({
        score: s.yourScore,
        ko: shown.r.ko,
        houseScore: shown.houseScore,
        rank: s.rank,
        players: s.playersToday ?? null,
        champ: s.result === 'took_throne' ? null : { name: holder, score: s.throneScore },
      })
    );
  }
  setText('result-server', `👑 ${holder} holds the throne`);
};

const showStartInfo = (today: Today): void => {
  el('s-champ').textContent = today.ghostName;
  el('s-champ-score').textContent = pts(today.ghost.final.score);
  el('s-total').textContent = today.total.toLocaleString('en-US');
  showCell('s-total-cell', today.online);
  el('s-streak').textContent = streakText(today.streak);
  showCell('s-streak-cell', today.online && today.streak > 0);
  el('s-best').textContent = today.bestStreak > today.streak ? `best ${today.bestStreak}` : '';
  el('credit').textContent = today.online
    ? `by u/${CREATOR}\nA new siege every day at 00:00 UTC`
    : `by u/${CREATOR}\nOffline practice`;
};

/**
 * Canvas size in device pixels matching the container's aspect, so the scene can lay itself
 * out edge to edge instead of letterboxing a fixed 9:16 world.
 */
const canvasSize = (): { width: number; height: number } => {
  const box = el('game-container');
  const w = Math.max(1, box.clientWidth || window.innerWidth);
  const h = Math.max(1, box.clientHeight || window.innerHeight);
  let k = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
  k = Math.min(k, 2600 / Math.max(w, h));
  return { width: Math.round(w * k), height: Math.round(h * k) };
};

const boot = async (): Promise<void> => {
  const today = await loadToday();
  const info = TWIST_INFO[today.twistId];
  el('twist-name').textContent = info.name;
  el('twist-blurb').textContent = info.blurb;
  el('start-day').textContent = `Day #${today.dayNumber}`;
  showStartInfo(today);
  /** Today's house ghost score, when the house still held the throne at load. */
  const todayHouse = today.ghostName === HOUSE_NAME ? today.ghost.final.score : null;

  const size = canvasSize();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: '#3c352f',
    width: size.width,
    height: size.height,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 },
    scene: [],
  });

  const startBtn = button('start-btn');
  const againBtn = button('again-btn');
  const shareBtn = button('share-btn');
  const joinBtn = button('join-btn');
  let ready = false;
  let busy = false;
  let runId: string | null = null;
  /** Last run the server recorded: the one "Share to the Siege Log" posts. */
  let sharedRunId: string | null = null;
  let playsLeft = today.playsLeft;
  let subscribed = today.subscribed;
  let countdown: number | undefined;

  const updateStart = (): void => {
    startBtn.disabled = !ready || (today.online && playsLeft <= 0);
    startBtn.textContent = today.online
      ? `Siege the Throne (${playsLeft} left)`
      : 'Siege the Throne';
  };

  const updateAgain = (): void => {
    const out = today.online && playsLeft <= 0;
    againBtn.disabled = busy || out;
    if (!out) {
      window.clearInterval(countdown);
      countdown = undefined;
      againBtn.textContent = today.online
        ? `Siege again (${playsLeft} left)`
        : 'Play again';
      return;
    }
    const tick = (): void => {
      againBtn.textContent = `Next siege in ${formatCountdown(msUntilNextUtcDay(Date.now()))}`;
    };
    tick();
    countdown ??= window.setInterval(tick, 1000);
  };

  const updateSocial = (): void => {
    const canAct = today.online && today.username !== null;
    shareBtn.classList.toggle('hidden', !canAct || sharedRunId === null);
    joinBtn.classList.toggle(
      'hidden',
      !canAct || subscribed || today.subreddit === null
    );
    if (today.subreddit)
      joinBtn.textContent = `Join r/${today.subreddit} for tomorrow's siege`;
  };

  const onShare = async (e: Event): Promise<void> => {
    const id = sharedRunId;
    if (!id || shareBtn.disabled) return;
    shareBtn.disabled = true;
    // Ask Reddit for comment-as-you consent if needed (experimental; older clients just say yes).
    const allowed = await canRunAsUser(e).catch(() => true);
    if (!allowed) {
      shareBtn.disabled = false;
      setText('result-msg', 'Sharing needs permission to comment as you.');
      return;
    }
    shareBtn.textContent = 'Posting…';
    const r = await shareRun(id);
    if (r.ok && r.data.type === 'share') {
      shareBtn.textContent = '✓ Shared to the Siege Log';
      showToast('Posted to the Siege Log');
      return;
    }
    if (r.ok || r.error?.code !== 'conflict') shareBtn.disabled = false;
    shareBtn.textContent = 'Share to the Siege Log';
    setText(
      'result-msg',
      r.ok ? 'Could not share.' : (r.error?.message ?? 'Could not share.')
    );
  };

  const onJoin = async (): Promise<void> => {
    if (joinBtn.disabled) return;
    joinBtn.disabled = true;
    const r = await subscribe();
    joinBtn.disabled = false;
    // On failure (e.g. user actions not approved yet) hide the button rather than nag.
    subscribed = true;
    if (r.ok) showToast(`Welcome to r/${today.subreddit ?? ''}!`);
    else setText('result-msg', r.error?.message ?? 'Could not join right now.');
    updateSocial();
  };

  const run = async (overlay: 'start' | 'result'): Promise<void> => {
    if (!ready || busy) return;
    unlockAudio();
    const btn = overlay === 'start' ? startBtn : againBtn;
    const msgId = overlay === 'start' ? 'start-msg' : 'result-msg';
    if (!today.online) {
      el(overlay).classList.add('hidden');
      game.events.emit(RUN_START);
      return;
    }
    busy = true;
    btn.disabled = true;
    setText(msgId, null);
    const r = await startRun();
    busy = false;
    if (!r.ok) {
      if (r.error?.code === 'no_plays') {
        playsLeft = 0;
        setText(msgId, NO_PLAYS_MSG);
        if (overlay === 'start') updateStart();
      } else {
        setText(
          msgId,
          r.error?.message ?? 'Could not reach the throne. Try again.'
        );
        btn.disabled = false;
      }
      if (overlay === 'result') updateAgain();
      return;
    }
    runId = r.data.runId;
    playsLeft = r.data.playsLeft;
    sharedRunId = null;
    const opp: RunOpponent = {
      ghost: r.data.opponent,
      ghostName: r.data.opponentName,
    };
    el(overlay).classList.add('hidden');
    btn.disabled = false;
    game.events.emit(RUN_START, opp);
  };

  const onRunEnd = async (result: RunResult): Promise<void> => {
    showLocalResult(result, todayHouse);
    shareBtn.disabled = false;
    shareBtn.textContent = 'Share to the Siege Log';
    updateSocial();
    if (!today.online || !runId) {
      updateAgain();
      return;
    }
    const id = runId;
    runId = null;
    busy = true;
    updateAgain();
    setText('result-msg', 'Sending your siege to the throne…');
    const r = await submitRun(id, result.timeline);
    busy = false;
    if (r.ok && r.data.type === 'submit') {
      playsLeft = r.data.playsLeft;
      sharedRunId = id;
      showServerResult(r.data);
      setText('result-msg', null);
      updateSocial();
      void showBoard();
    } else {
      setText(
        'result-msg',
        r.ok
          ? 'Unexpected reply from the throne.'
          : (r.error?.message ?? 'Could not reach the throne.')
      );
    }
    updateAgain();
  };

  game.events.once(SCENE_READY, () => {
    ready = true;
    updateStart();
  });
  if (today.online && playsLeft <= 0) setText('start-msg', NO_PLAYS_MSG);
  game.events.on(RUN_END, (result: RunResult) => void onRunEnd(result));
  startBtn.addEventListener('click', () => void run('start'));
  againBtn.addEventListener('click', () => void run('result'));
  shareBtn.addEventListener('click', (e) => void onShare(e));
  joinBtn.addEventListener('click', () => void onJoin());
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
  updateStart();
  updateAgain();
  updateSocial();

  game.scene.add('Play', Play, true, today);

  // Rotation / window resize / Reddit expanded-mode changes: re-lay out once the size settles.
  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const scene = game.scene.getScene('Play');
      if (scene instanceof Play) {
        const next = canvasSize();
        scene.relayout(next.width, next.height);
      }
    }, 200);
  });
};

document.addEventListener('DOMContentLoaded', () => {
  void boot();
});
