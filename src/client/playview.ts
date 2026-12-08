// The contract between game.ts (cards, server, pause, social) and a play surface. Two
// implementations: the Phaser scene (view2d.ts wrapping scenes/Play.ts, always bundled) and the
// three.js view (three/view3d.ts, loaded with a dynamic import). game.ts only talks to this.

import type { Today } from './data';
import type { RunOpponent, RunResult } from './run.ts';

export type ViewKind = '2d' | '3d';

/** Why a 3D view gave up; game.ts then switches to 2D and remembers it for the session. */
export type FailReason = 'no-webgl' | 'context-failed' | 'import-failed' | 'slow-frames' | 'context-lost' | 'error';

/** Callbacks a view makes into game.ts. */
export type PlayHost = {
  /** The view can start a run (first build, and again after restart()). Enables the start button. */
  onReady: () => void;
  /** The run finished (time or KO): timeline and stats for the result card / submit. */
  onRunEnd: (result: RunResult) => void;
  /** The window lost focus (auto-pause, like Phaser's BLUR). */
  onBlur: () => void;
  /**
   * The view cannot continue. `run` is set when a run was in progress: the engine timeline so far is
   * discarded (never submitted) and game.ts restarts that same run (same opponent) in 2D.
   */
  onFail: (reason: FailReason, run: RunOpponent | null) => void;
};

/**
 * One play surface. Mirrors what game.ts did with the Phaser game + Play scene:
 * RUN_START -> startRun, Play.pauseRun / resumeRun, Play.relayout, scene.restart(today),
 * SCENE_READY -> host.onReady, RUN_END -> host.onRunEnd. The mute toggle lives inside each view
 * (audio.ts isMuted / setMuted are shared, so the choice carries across views).
 */
export type PlayView = {
  readonly kind: ViewKind;
  /**
   * Starts a run now, synchronously (the clock starts inside the caller's click). Without `opp` the
   * day's loaded ghost is raced (unranked practice); with it, the server-assigned opponent.
   */
  startRun: (opp?: RunOpponent) => void;
  /** Freezes the game clock; false when there is nothing to pause (no live run). */
  pauseRun: () => boolean;
  /** Restarts the clock where it stopped. */
  resumeRun: () => void;
  /** The container changed size (resize / rotation / expanded mode). */
  relayout: () => void;
  /** New day or reconnect from the idle start card: rebuild for `today`, then host.onReady again. */
  restart: (today: Today) => void;
  /** Tear down (fallback switch). Must not emit onRunEnd. */
  destroy: () => void;
};

/** Builds a view inside `container` for `today`. May throw (3D: no WebGL / context failure). */
export type PlayViewFactory = (container: HTMLElement, today: Today, host: PlayHost) => PlayView;
