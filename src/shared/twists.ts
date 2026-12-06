// Display names for daily twists (dependency-free so the splash and server stay light).

import type { TwistId } from './engine/rules.ts';

export const TWIST_INFO: Record<TwistId, { name: string; blurb: string }> = {
  classic: { name: 'Classic Siege', blurb: 'The standard assault.' },
  rush: { name: 'Rush', blurb: 'Walls rise every 5 seconds.' },
  calm: { name: 'Calm Banners', blurb: 'Only three crests. Chains come easier.' },
  heavy: { name: 'Heavy Boulders', blurb: 'Every volley hurls one extra boulder.' },
  deepStart: { name: 'Deep Start', blurb: 'The courtyard starts four rows deep.' },
};
