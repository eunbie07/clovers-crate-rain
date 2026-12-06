import { reddit } from '@devvit/web/server';
import { dayNumber } from '../../shared/social';

/** Sets the 👑 champion user flair (shared by the throne take and the self-test). */
export const setChampionFlair = (subredditName: string, username: string, dayIndex: number): Promise<void> =>
  reddit.setUserFlair({
    subredditName,
    username,
    text: `👑 Champion · Day ${dayNumber(dayIndex)}`,
    backgroundColor: '#b3261e',
    textColor: 'light',
  });
