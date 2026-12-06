import * as Phaser from 'phaser';
import { canRunAsUser, showToast } from '@devvit/web/client';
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

const sieges = (n: number): string =>
  `${n} siege${n === 1 ? '' : 's'} left today`;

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

/** Small-caps outcome line above the result headline. */
const setKicker = (text: string, win: boolean): void => {
  const k = el('result-kicker');
  k.textContent = text;
  k.classList.toggle('win', win);
};

const showLocalResult = (r: RunResult): void => {
  setKicker(r.ko ? 'Walls breached' : r.win ? 'Victory' : 'Defeat', r.win);
  el('result-title').textContent = r.win
    ? 'You took the throne!'
    : 'The champion holds';
  el('result-sub').textContent = r.ko
    ? 'A column reached the battlements. Keep your stacks low.'
    : r.win
      ? `You beat ${r.ghostName} by ${r.score - r.ghostScore}.`
      : `${r.ghostName} wins by ${r.ghostScore - r.score}.`;
  el('r-score').textContent = String(r.score);
  el('r-ghost').textContent = String(r.ghostScore);
  el('r-chain').textContent = String(r.maxChain);
  el('r-blocked').textContent = String(r.stonesBlocked);
  el('r-rank').textContent = '—';
  el('r-streak').textContent = '—';
  setText('result-server', null);
  setText('result-msg', null);
  el('result-log').classList.add('hidden');
  el('result').classList.remove('hidden');
};

const showServerResult = (s: SubmitResponse): void => {
  const holder = displayName(s.champion.username);
  const won = s.result === 'took_throne' || s.beatOpponent;
  if (won) setKicker('Victory', true);
  else if (el('result-kicker').classList.contains('win')) setKicker('Defeat', false);
  if (s.result === 'took_throne') {
    el('result-title').textContent = 'You took the throne!';
  } else if (s.result === 'lost') {
    el('result-title').textContent = 'The champion holds';
  } else if (s.beatOpponent) {
    el('result-title').textContent = 'Victory — but the throne moved on';
    el('result-sub').textContent =
      `${holder} already holds it with ${s.throneScore}.`;
  } else {
    el('result-title').textContent = 'The champion holds';
  }
  el('r-ghost').textContent = String(s.throneScore);
  el('r-rank').textContent = s.rank === null ? '—' : `#${s.rank}`;
  el('r-streak').textContent = streakText(s.streak);
  setText(
    'result-server',
    `👑 ${holder} holds the throne · ${sieges(s.playsLeft)}`
  );
};

const showStartInfo = (today: Today): void => {
  el('s-champ').textContent = today.ghostName;
  el('s-champ-score').textContent = `${today.ghost.final.score.toLocaleString('en-US')} pts`;
  el('s-total').textContent = today.online ? today.total.toLocaleString('en-US') : '—';
  el('s-streak').textContent = today.online ? streakText(today.streak) : '—';
  el('s-best').textContent =
    today.online && today.bestStreak > 0 ? `best ${today.bestStreak}` : '';
  el('credit').textContent = today.online
    ? `by u/${CREATOR} · a new siege every day at 00:00 UTC`
    : `by u/${CREATOR} · offline practice`;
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
    showLocalResult(result);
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
