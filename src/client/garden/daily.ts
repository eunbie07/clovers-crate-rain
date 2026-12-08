// Clover's Crate Rain daily record, kept on this device only (no server): personal best, the day
// streak and today's result, plus the plain-text share line. Storage may be missing or blocked
// (private mode, quotas): every read falls back to "nothing saved" and writes are best effort.

/** Storage access (the page passes guarded localStorage helpers; tests pass a map). */
export type Store = { read: (key: string) => string | null; write: (key: string, value: string) => void };

const KEY = 'garden-daily-v1';

export type DailyRecord = {
  /** Best score ever on this device. */
  best: number;
  /** Day index of the last finished run, and how many days in a row up to it. */
  lastDay: number;
  streak: number;
};

export type DailyOutcome = DailyRecord & { newBest: boolean; prevBest: number };

const EMPTY: DailyRecord = { best: 0, lastDay: -1, streak: 0 };

export const loadDaily = (store: Store): DailyRecord => {
  let raw: string | null;
  try {
    raw = store.read(KEY);
  } catch {
    raw = null;
  }
  if (!raw) return { ...EMPTY };
  try {
    const v = JSON.parse(raw) as Partial<DailyRecord>;
    const num = (x: unknown, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    return { best: Math.max(0, num(v.best, 0)), lastDay: num(v.lastDay, -1), streak: Math.max(0, num(v.streak, 0)) };
  } catch {
    return { ...EMPTY };
  }
};

/** Records a finished run on `day` (pure: returns the new record and what changed). */
export const nextDaily = (rec: DailyRecord, day: number, score: number): DailyOutcome => {
  const streak = rec.lastDay === day ? Math.max(1, rec.streak) : rec.lastDay === day - 1 ? rec.streak + 1 : 1;
  const best = Math.max(rec.best, score);
  return { best, lastDay: Math.max(rec.lastDay, day), streak, newBest: score > rec.best, prevBest: rec.best };
};

/** Records a finished run and saves it (best effort). */
export const recordDaily = (store: Store, day: number, score: number): DailyOutcome => {
  const out = nextDaily(loadDaily(store), day, score);
  try {
    store.write(KEY, JSON.stringify({ best: out.best, lastDay: out.lastDay, streak: out.streak }));
  } catch {
    // Storage unavailable: today's result still shows, it just won't be remembered.
  }
  return out;
};

export type ShareInput = {
  title: string;
  dayNumber: number;
  you: number;
  rival: number;
  rivalName: string;
  win: boolean;
  ko: boolean;
  bestChain: number;
  bonks: number;
  streak: number;
};

/** The rival's recorded run, as much of it as the result needs. */
export type RivalRun = { events: readonly { t: number; scoreAfter: number }[]; final: { score: number; endT: number } };

/**
 * Bramble's score when the run ended at `endT` (game ms): what the HUD shows at that moment and
 * what the result card and share line show. A full run ends at the clock, where this is his final
 * score (the number the win is decided on); a run that ended early by planter overflow is a loss
 * whatever he had, so the card keeps the score he had when the planter filled, the same one the HUD
 * froze on.
 */
export const rivalScoreAt = (ghost: RivalRun, endT: number): number => {
  if (endT >= ghost.final.endT) return ghost.final.score;
  let score = 0;
  for (const e of ghost.events) {
    if (e.t > endT) break;
    score = e.scoreAfter;
  }
  return score;
};

/** The duel's outcome: planter overflow always loses; otherwise beat his full-run score. */
export const duelOutcome = (you: number, ghost: RivalRun, endT: number, ko: boolean): { rival: number; win: boolean } => ({
  rival: rivalScoreAt(ghost, endT),
  win: !ko && you > ghost.final.score,
});

/** One plain-text line for the clipboard (no emoji, no links). */
export const shareLine = (r: ShareInput): string => {
  const verdict = r.ko ? 'planter full' : r.win ? `won by ${r.you - r.rival}` : r.you === r.rival ? 'tie' : `lost by ${r.rival - r.you}`;
  return `${r.title}, day ${r.dayNumber}: Clover ${r.you} vs ${r.rivalName} ${r.rival}, ${verdict}. Best chain ${r.bestChain}, bonks ${r.bonks}. Streak ${r.streak}.`;
};

/** Copies text to the clipboard; resolves false when the page may not. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection copy.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'offscreen';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
};
