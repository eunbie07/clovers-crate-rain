// The Phaser play surface (scenes/Play.ts) behind the PlayView contract. Always bundled: it is the
// fallback whenever the 3D view cannot run, and `?view=2d` forces it.

import * as Phaser from 'phaser';
import { Play, RUN_END, RUN_START, SCENE_READY } from './scenes/Play';
import type { PlayViewFactory } from './playview.ts';
import type { RunOpponent, RunResult } from './run.ts';

/**
 * Canvas size in device pixels matching the container's aspect, so the scene can lay itself
 * out edge to edge instead of letterboxing a fixed 9:16 world.
 */
const canvasSize = (box: HTMLElement): { width: number; height: number } => {
  const w = Math.max(1, box.clientWidth || window.innerWidth);
  const h = Math.max(1, box.clientHeight || window.innerHeight);
  let k = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
  k = Math.min(k, 2600 / Math.max(w, h));
  return { width: Math.round(w * k), height: Math.round(h * k) };
};

export const createView2D: PlayViewFactory = (container, today, host) => {
  const size = canvasSize(container);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    backgroundColor: '#3c352f',
    width: size.width,
    height: size.height,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 },
    scene: [],
  });
  // Also fires after a scene restart (relayout / reconnect).
  game.events.on(SCENE_READY, () => host.onReady());
  game.events.on(RUN_END, (result: RunResult) => host.onRunEnd(result));
  game.events.on(Phaser.Core.Events.BLUR, () => host.onBlur());
  game.scene.add('Play', Play, true, today);

  const scene = (): Play | null => {
    const s = game.scene.getScene('Play');
    return s instanceof Play ? s : null;
  };

  return {
    kind: '2d',
    startRun: (opp?: RunOpponent) => {
      game.events.emit(RUN_START, opp);
    },
    pauseRun: () => scene()?.pauseRun() ?? false,
    resumeRun: () => scene()?.resumeRun(),
    relayout: () => {
      const next = canvasSize(container);
      scene()?.relayout(next.width, next.height);
    },
    restart: (t) => {
      scene()?.scene.restart(t);
    },
    destroy: () => {
      game.events.removeAllListeners();
      game.destroy(true);
    },
  };
};
