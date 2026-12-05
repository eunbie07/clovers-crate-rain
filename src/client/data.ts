// Daily data source. Offline for now: everything derives from the UTC date.
// Later this becomes a fetch('/api/today') call; keep the shape stable.

import { twistForDay, type Rules, type TwistId } from '../shared/engine/rules';
import type { Timeline } from '../shared/engine/timeline';
import { generateHouseTimeline } from '../shared/gen/bot';

export { TWIST_INFO } from './twists';

export type Today = {
  day: number;
  seed: string;
  twistId: TwistId;
  rules: Rules;
  ghost: Timeline;
  ghostName: string;
};

const DAY_MS = 86_400_000;

export const loadToday = async (): Promise<Today> => {
  const day = Math.floor(Date.now() / DAY_MS);
  const { id: twistId, rules } = twistForDay(day);
  const seed = `day-${day}`;
  return { day, seed, twistId, rules, ghost: generateHouseTimeline(rules, seed), ghostName: 'House Champion' };
};
