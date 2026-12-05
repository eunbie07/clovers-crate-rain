// Display names for daily twists (kept dependency-free so the splash stays light).

import type { TwistId } from '../shared/engine/rules';

export const TWIST_INFO: Record<TwistId, { name: string; blurb: string }> = {
  classic: { name: 'Classic Siege', blurb: 'The standard assault.' },
  rush: { name: 'Rush', blurb: 'Walls rise every 5 seconds.' },
  calm: { name: 'Calm Banners', blurb: 'Only three crests. Chains come easier.' },
  heavy: { name: 'Heavy Boulders', blurb: 'Every volley hurls one extra stone.' },
  deepStart: { name: 'Deep Start', blurb: 'The courtyard starts four rows deep.' },
};
