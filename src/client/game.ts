import * as Phaser from 'phaser';
import { loadToday, TWIST_INFO } from './data';
import { unlockAudio } from './audio';
import { Play, RENDER_ZOOM, RUN_END, RUN_START, SCENE_READY, WORLD_H, WORLD_W, type RunResult } from './scenes/Play';

const el = (id: string): HTMLElement => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e;
};

const button = (id: string): HTMLButtonElement => {
  const e = el(id);
  if (!(e instanceof HTMLButtonElement)) throw new Error(`#${id} is not a button`);
  return e;
};

const showResult = (r: RunResult): void => {
  el('result-title').textContent = r.win ? 'You took the throne!' : 'The champion holds';
  el('result-sub').textContent = r.ko
    ? 'Your walls were breached.'
    : r.win
      ? `You beat ${r.ghostName} by ${r.score - r.ghostScore}.`
      : `${r.ghostName} wins by ${r.ghostScore - r.score}.`;
  el('r-score').textContent = String(r.score);
  el('r-ghost').textContent = String(r.ghostScore);
  el('r-chain').textContent = String(r.maxChain);
  el('r-blocked').textContent = String(r.stonesBlocked);
  el('result').classList.remove('hidden');
};

const boot = async (): Promise<void> => {
  const today = await loadToday();
  const info = TWIST_INFO[today.twistId];
  el('twist-name').textContent = info.name;
  el('twist-blurb').textContent = info.blurb;
  const date = new Date(today.day * 86_400_000).toISOString().slice(0, 10);
  el('start-day').textContent = `${date} · vs ${today.ghostName}`;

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
  const run = (overlay: string) => {
    unlockAudio();
    el(overlay).classList.add('hidden');
    game.events.emit(RUN_START);
  };
  game.events.once(SCENE_READY, () => {
    startBtn.disabled = false;
  });
  game.events.on(RUN_END, showResult);
  startBtn.addEventListener('click', () => run('start'));
  button('again-btn').addEventListener('click', () => run('result'));

  game.scene.add('Play', Play, true, today);
};

document.addEventListener('DOMContentLoaded', () => {
  void boot();
});
