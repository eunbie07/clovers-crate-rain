// Pure Snoovatar helpers (no Devvit imports, so node --test can load them).

/** Avatar URLs stay cached a day; a changed Snoovatar shows up by tomorrow. */
export const AVATAR_TTL_S = 86_400;
/** Longest /api/today and /api/log wait on avatar lookups before answering without them. */
export const AVATAR_BUDGET_MS = 600;
/** Cached "this user has no usable Snoovatar", so we don't ask Reddit again until the TTL ends. */
export const NO_AVATAR = '-';

export const avatarKey = (user: string): string => `user:${user}:avatar`;

const REDDIT_IMAGE_HOSTS = ['redd.it', 'redditmedia.com', 'redditstatic.com'];

/**
 * The Snoovatar URL when it is an https image on a Reddit image host, else null. The webview
 * only gets URLs we expect Reddit to serve, never an arbitrary host.
 */
export const safeAvatarUrl = (url: unknown): string | null => {
  if (typeof url !== 'string' || url.length > 2048) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  return REDDIT_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ? u.href : null;
};

/** Cache value -> avatar: undefined = not cached, null = cached as none. */
export const parseAvatarCache = (raw: string | null | undefined): string | null | undefined => {
  if (raw === undefined || raw === null) return undefined;
  if (raw === NO_AVATAR) return null;
  return safeAvatarUrl(raw);
};

/** `p`'s value, or `fallback` once `ms` passes (the promise keeps running; errors become `fallback`). */
export const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
