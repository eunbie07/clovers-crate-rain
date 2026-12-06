import * as Phaser from 'phaser';
import {
  loadLog,
  loadToday,
  startRun,
  submitRun,
  TWIST_INFO,
  type Today,
} from './data';
import { unlockAudio } from './audio';
import {
  Play,
  RENDER_ZOOM,
  RUN_END,
  RUN_START,
  SCENE_READY,
  WORLD_H,
  WORLD_W,
  type RunOpponent,
  type RunResult,
} from './scenes/Play';
import {
  HOUSE_NAME,
  type LogResponse,
  type SubmitResponse,
} from '../shared/api';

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
  box.classList.toggle('hidden', box.childElementCount === 0);
};

const showBoard = async (id: string): Promise<void> => {
  const r = await loadLog();
  if (r.ok && r.data.type === 'log') renderBoard(id, r.data);
};

const showLocalResult = (r: RunResult): void => {
  el('result-title').textContent = r.win
    ? 'You took the throne!'
    : 'The champion holds';
  el('result-sub').textContent = r.ko
    ? 'Your walls were breached.'
    : r.win
      ? `You beat ${r.ghostName} by ${r.score - r.ghostScore}.`
      : `${r.ghostName} wins by ${r.ghostScore - r.score}.`;
  el('r-score').textContent = String(r.score);
  el('r-ghost').textContent = String(r.ghostScore);
  el('r-chain').textContent = String(r.maxChain);
  el('r-blocked').textContent = String(r.stonesBlocked);
  setText('result-server', null);
  setText('result-msg', null);
  el('result-board').classList.add('hidden');
  el('result').classList.remove('hidden');
};

const showServerResult = (s: SubmitResponse): void => {
  const holder = displayName(s.champion.username);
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
  const rank = s.rank === null ? '' : ` · Rank #${s.rank} today`;
  setText(
    'result-server',
    `👑 ${holder} — ${s.throneScore}${rank} · ${sieges(s.playsLeft)}`
  );
};

const showStartInfo = (today: Today): void => {
  if (!today.online) {
    setText(
      'start-throne',
      `👑 ${today.ghostName} — ${today.ghost.final.score} · offline practice`
    );
    return;
  }
  setText(
    'start-throne',
    `👑 ${today.ghostName} — ${today.ghost.final.score} · ${sieges(today.playsLeft)}`
  );
};

const boot = async (): Promise<void> => {
  const today = await loadToday();
  const info = TWIST_INFO[today.twistId];
  el('twist-name').textContent = info.name;
  el('twist-blurb').textContent = info.blurb;
  const date = new Date(today.day * 86_400_000).toISOString().slice(0, 10);
  el('start-day').textContent = `${date} · vs ${today.ghostName}`;
  showStartInfo(today);
  if (today.online) void showBoard('start-board');

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: '#d9c393',
    width: WORLD_W * RENDER_ZOOM,
    height: WORLD_H * RENDER_ZOOM,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 },
    scene: [],
  });

  const startBtn = button('start-btn');
  const againBtn = button('again-btn');
  let ready = false;
  let busy = false;
  let runId: string | null = null;
  let playsLeft = today.playsLeft;

  const updateAgain = (): void => {
    againBtn.disabled = busy || (today.online && playsLeft <= 0);
    againBtn.textContent = today.online
      ? `Siege again (${playsLeft} left)`
      : 'Play again';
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
        void showBoard(overlay === 'start' ? 'start-board' : 'result-board');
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
      showServerResult(r.data);
      setText('result-msg', playsLeft <= 0 ? NO_PLAYS_MSG : null);
      void showBoard('result-board');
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
    startBtn.disabled = today.online && playsLeft <= 0;
  });
  if (today.online && playsLeft <= 0) setText('start-msg', NO_PLAYS_MSG);
  game.events.on(RUN_END, (result: RunResult) => void onRunEnd(result));
  startBtn.addEventListener('click', () => void run('start'));
  againBtn.addEventListener('click', () => void run('result'));
  updateAgain();

  game.scene.add('Play', Play, true, today);
};

document.addEventListener('DOMContentLoaded', () => {
  void boot();
});
