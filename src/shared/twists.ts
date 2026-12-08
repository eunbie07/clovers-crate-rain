// Display names for daily twists (dependency-free so the splash and server stay light).

import type { TwistId } from './engine/rules.ts';

export const TWIST_INFO: Record<TwistId, { name: string; blurb: string }> = {
  classic: { name: 'Sunny Day', blurb: 'Plain rules. Cleanest scores.' },
  rush: { name: 'Mole Day', blurb: 'The soil rises every 6 seconds.' },
  calm: { name: 'Three Kinds Day', blurb: 'Three crate kinds: easier matches.' },
  heavy: { name: 'Acorn Season', blurb: 'One more acorn per throw.' },
  deepStart: { name: 'Messy Shed', blurb: 'The planter starts four rows full.' },
};
