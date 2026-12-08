// The day as the garden code sees it (upstream: src/client/day.ts, whose offlineToday and ?day
// query are not used here: gardenview.ts builds this from the host app's Today).

import type { Rules, TwistId } from '../../shared/engine/rules';
import type { Timeline } from '../../shared/engine/timeline';

export type Today = {
  day: number;
  dayNumber: number;
  date: string;
  seed: string;
  twistId: TwistId;
  twistName: string;
  twistBlurb: string;
  rules: Rules;
  ghost: Timeline;
  ghostName: string;
};
