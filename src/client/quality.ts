// Frame-time watchdog for the 3D view: pure logic (unit tested). Fed one frame time per rendered
// frame; every WINDOW frames it judges the average and steps the quality ladder down
// (pixel ratio -> shadows -> particles). If the average is still too slow at the lowest step it
// asks for the 2D fallback.

export type QualityStep = 'full' | 'lowDpr' | 'noShadows' | 'noParticles';
export const QUALITY_STEPS: readonly QualityStep[] = ['full', 'lowDpr', 'noShadows', 'noParticles'];

export type QualityAction = { kind: 'none' } | { kind: 'lower'; step: QualityStep } | { kind: 'fallback'; avgMs: number };

/** Average frame time above this is "bad" (about 25 fps). */
export const SLOW_FRAME_MS = 40;
/** Frames per judgement window. */
export const WINDOW = 45;
/** Frames ignored after a start / quality change / resume (shader compiles, first uploads). */
export const SETTLE = 15;
/** A single gap this long is a hidden tab / pause / debugger, not rendering cost: ignored. */
export const GAP_MS = 250;

export class QualityLadder {
  step: QualityStep = 'full';
  /** Once the view has proved itself (a good window at some step) it stops asking for 2D. */
  private settled = false;
  private skip = SETTLE;
  private sum = 0;
  private n = 0;

  /** Restart measuring (run start, resume, resize). */
  reset(): void {
    this.skip = SETTLE;
    this.sum = 0;
    this.n = 0;
  }

  /** Stop judging for good (the view looked fine long enough). */
  get done(): boolean {
    return this.settled;
  }

  frame(ms: number): QualityAction {
    if (this.settled || !(ms > 0)) return { kind: 'none' };
    if (ms >= GAP_MS) {
      this.reset();
      return { kind: 'none' };
    }
    if (this.skip > 0) {
      this.skip--;
      return { kind: 'none' };
    }
    this.sum += ms;
    this.n++;
    if (this.n < WINDOW) return { kind: 'none' };
    const avg = this.sum / this.n;
    this.reset();
    if (avg <= SLOW_FRAME_MS) {
      this.settled = true;
      return { kind: 'none' };
    }
    const i = QUALITY_STEPS.indexOf(this.step);
    const next = QUALITY_STEPS[i + 1];
    if (next) {
      this.step = next;
      return { kind: 'lower', step: next };
    }
    return { kind: 'fallback', avgMs: avg };
  }
}

/** Pixel ratio for a quality step (capped at 2 at full, 1 once lowered). */
export const pixelRatioFor = (step: QualityStep, devicePixelRatio: number): number =>
  step === 'full' ? Math.min(2, Math.max(1, devicePixelRatio || 1)) : 1;

export const shadowsFor = (step: QualityStep): boolean => step === 'full' || step === 'lowDpr';
export const particlesFor = (step: QualityStep): boolean => step !== 'noParticles';
