// Frame-time watchdog for the 3D view: pure logic (unit tested). Fed one frame time per frame of
// play (not on the idle cards); every WINDOW frames it judges the average and steps the quality ladder down
// (pixel ratio -> shadows -> particles). If the average is still too slow at the lowest step it
// asks for the 2D fallback, but only until one window has been good (settled).

export type QualityStep = 'full' | 'lowDpr' | 'noShadows' | 'noParticles';
export const QUALITY_STEPS: readonly QualityStep[] = ['full', 'lowDpr', 'noShadows', 'noParticles'];

export type QualityAction = { kind: 'none' } | { kind: 'lower'; step: QualityStep } | { kind: 'fallback'; avgMs: number };

/** Average frame time above this is "bad" (about 25 fps). */
export const SLOW_FRAME_MS = 40;
/** Frames per judgement window. */
export const WINDOW = 45;
/** A window also closes once it holds this much frame time (very slow devices judge in ~1.5 s). */
export const WINDOW_MAX_MS = 1500;
/** Fewest frames a time-closed window needs. */
export const WINDOW_MIN = 4;
/** Frames ignored after a start / quality change / resume (shader compiles, first uploads)... */
export const SETTLE = 15;
/** ...or this much frame time, whichever comes first. */
export const SETTLE_MAX_MS = 600;
/**
 * A single gap this long is a hidden tab / pause / debugger, not rendering cost: ignored. Shorter
 * slow frames count (on a 5 fps device every frame is ~200 ms and must still be judged).
 */
export const GAP_MS = 1000;
/** A window this slow (under ~8 fps) cannot be saved by the remaining steps: fall back at once. */
export const SEVERE_MS = 120;

export class QualityLadder {
  step: QualityStep = 'full';
  /** Once the view has proved itself (a good window at some step) it may still step down, never ask for 2D. */
  private settled = false;
  private skip = SETTLE;
  private skipMs = 0;
  private sum = 0;
  private n = 0;

  /** Restart measuring (run start, resume, resize). */
  reset(): void {
    this.skip = SETTLE;
    this.skipMs = 0;
    this.sum = 0;
    this.n = 0;
  }

  /** The view looked fine once: from now on it only steps down, never asks for 2D. */
  get done(): boolean {
    return this.settled;
  }

  frame(ms: number): QualityAction {
    if (!(ms > 0)) return { kind: 'none' };
    if (ms >= GAP_MS) {
      this.reset();
      return { kind: 'none' };
    }
    if (this.skip > 0 && this.skipMs < SETTLE_MAX_MS) {
      this.skip--;
      this.skipMs += ms;
      return { kind: 'none' };
    }
    this.sum += ms;
    this.n++;
    if (this.n < WINDOW && !(this.sum >= WINDOW_MAX_MS && this.n >= WINDOW_MIN)) return { kind: 'none' };
    const avg = this.sum / this.n;
    this.reset();
    if (avg <= SLOW_FRAME_MS) {
      this.settled = true;
      return { kind: 'none' };
    }
    const i = QUALITY_STEPS.indexOf(this.step);
    const next = QUALITY_STEPS[i + 1];
    // Settled: frames got slow later (busy siege): step down, but never ask for 2D again.
    if (next && (avg <= SEVERE_MS || this.settled)) {
      this.step = next;
      return { kind: 'lower', step: next };
    }
    return this.settled ? { kind: 'none' } : { kind: 'fallback', avgMs: avg };
  }
}

/** Pixel ratio for a quality step (capped at 2 at full, 1.25 on touch / small screens, 1 once lowered). */
export const pixelRatioFor = (step: QualityStep, devicePixelRatio: number, mobile = false): number =>
  step === 'full' ? Math.min(mobile ? 1.25 : 2, Math.max(1, devicePixelRatio || 1)) : 1;

export const shadowsFor = (step: QualityStep): boolean => step === 'full' || step === 'lowDpr';
export const particlesFor = (step: QualityStep): boolean => step !== 'noParticles';
