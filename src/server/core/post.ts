import { reddit } from '@devvit/web/server';
import { twistForDay } from '../../shared/engine/rules';
import { TWIST_INFO } from '../../shared/twists';
import { dayIndexOf, dayString } from './throne';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'throne-of-chains',
  });
};

/** Daily post titled with today's UTC date and twist. */
export const createDailyPost = async () => {
  const index = dayIndexOf(Date.now());
  const twist = TWIST_INFO[twistForDay(index).id];
  return await reddit.submitCustomPost({
    title: `Throne of Chains — ${dayString(index)}: ${twist.name}`,
  });
};
