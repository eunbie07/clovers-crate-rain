// Display names for daily twists (dependency-free so the splash and server stay light).

import type { TwistId } from './engine/rules.ts';

export const TWIST_INFO: Record<TwistId, { name: string; blurb: string }> = {
  classic: { name: 'Classic Siege', blurb: 'No tricks today. Just the wall.' },
  rush: { name: 'Sappers', blurb: 'Sappers push the wall up every 6 seconds.' },
  calm: { name: 'Three Banners', blurb: 'Just three crests today. Chains come easy.' },
  heavy: { name: 'Heavy Boulders', blurb: 'Each volley throws one more boulder at you.' },
  deepStart: { name: 'Rubble Morning', blurb: 'The courtyard starts four rows deep.' },
};
