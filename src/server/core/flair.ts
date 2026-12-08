import { reddit } from '@devvit/web/server';

/** Sets the "Top Hopper" champion user flair (shared by the top-spot take and the self-test). */
export const setChampionFlair = (subredditName: string, username: string, _dayIndex: number): Promise<void> =>
  reddit.setUserFlair({
    subredditName,
    username,
    text: 'Top Hopper',
    backgroundColor: '#b3261e',
    textColor: 'light',
  });
