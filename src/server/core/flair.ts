// "Top Hopper" champion flair (pure, no Devvit imports, unit-tested). The flair follows today's
// Golden Carrot holder and nothing else: reconciled after a takeover and by the daily crons.

export const CHAMPION_FLAIR_TEXT = 'Top Hopper';

/** The subset of the Devvit reddit client the flair writes through. */
export type FlairClient = {
  setUserFlair: (options: {
    subredditName: string;
    username: string;
    text: string;
    backgroundColor: string;
    textColor: 'dark';
  }) => Promise<void>;
};

/** Sets the "Top Hopper" champion user flair (shared by the flair sync and the self-test). */
export const setChampionFlair = (client: FlairClient, subredditName: string, username: string): Promise<void> =>
  client.setUserFlair({
    subredditName,
    username,
    text: CHAMPION_FLAIR_TEXT,
    backgroundColor: '#ff8a2a',
    textColor: 'dark',
  });

/** Reads and writes the flair sync needs (Redis + Reddit in the app, fakes in tests). */
export type FlairOps = {
  /** Today's Golden Carrot holder, read fresh; null while the house rival holds it. */
  holder: () => Promise<string | null>;
  /** Who the app's record says wears the app-set flair; null for nobody. */
  stored: () => Promise<string | null>;
  store: (user: string | null) => Promise<void>;
  /** The user's current flair text here; null when none or unknown. */
  flairText: (user: string) => Promise<string | null>;
  set: (user: string) => Promise<void>;
  remove: (user: string) => Promise<void>;
};

const ROUNDS = 3;

/**
 * Moves the flair to today's holder (or takes it off when the house rival holds the day). Every
 * writer re-reads holder and record after its own write, so racing takeovers converge on the
 * confirmed holder. A flair is only removed when the record says the app gave it to that user and
 * it still reads "Top Hopper" (a moderator or the user may have changed it since). Returns whether
 * the record matched the holder when it stopped. A failed set throws with the record unchanged.
 */
export const syncChampionFlair = async (ops: FlairOps): Promise<boolean> => {
  for (let round = 0; round < ROUNDS; round++) {
    const [holder, stored] = await Promise.all([ops.holder(), ops.stored()]);
    if (holder === stored) return true;
    if (stored) {
      try {
        if ((await ops.flairText(stored))?.trim() === CHAMPION_FLAIR_TEXT) await ops.remove(stored);
      } catch (error) {
        console.warn('flair clear failed', error);
      }
    }
    if (holder) await ops.set(holder);
    await ops.store(holder);
  }
  return false;
};
