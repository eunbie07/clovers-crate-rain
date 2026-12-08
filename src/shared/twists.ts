// Display names for daily twists (dependency-free so the splash and server stay light).

import type { TwistId } from './engine/rules.ts';

export const TWIST_INFO: Record<TwistId, { name: string; blurb: string }> = {
  classic: { name: 'Sunny Day', blurb: 'Plain rules, no extras. The cleanest scores.' },
  rush: { name: 'Mole Day', blurb: 'A mole pushes the soil up every 6 seconds.' },
  calm: { name: 'Three Veg Day', blurb: 'Only three kinds of veg, so matches come easier.' },
  heavy: { name: 'Acorn Season', blurb: 'Each throw has one more acorn in it.' },
  deepStart: { name: 'Messy Shed', blurb: 'The planter starts four rows full.' },
};
