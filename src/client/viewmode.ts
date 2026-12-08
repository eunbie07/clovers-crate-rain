// Which play surface to use: pure decision logic (unit tested) plus tiny storage helpers.

import type { ViewKind } from './playview.ts';

/** sessionStorage key: set to the fail reason once the 3D view fell back, so the session stays 2D. */
export const VIEW_FALLBACK_KEY = 'toc-view-fallback';

export type ViewChoice = { view: ViewKind; reason: string };

/** `?view=2d|3d` from a location.search string (null when absent / anything else). */
export const forcedView = (search: string): ViewKind | null => {
  const v = new URLSearchParams(search).get('view');
  return v === '2d' || v === '3d' ? v : null;
};

/** `?debug=1` (test hooks). */
export const debugFlag = (search: string): boolean => new URLSearchParams(search).get('debug') === '1';

/**
 * 3D by default. `?view=` wins over everything (`?view=3d` still needs WebGL to exist: without it
 * the 3D view would just fail, so it falls back like any failure). Otherwise a fallback earlier in
 * this session, or no WebGL at all, picks 2D.
 */
export const chooseView = (o: { search: string; fallback: string | null; webgl: boolean }): ViewChoice => {
  const forced = forcedView(o.search);
  if (forced === '2d') return { view: '2d', reason: 'forced' };
  if (!o.webgl) return { view: '2d', reason: 'no-webgl' };
  if (forced === '3d') return { view: '3d', reason: 'forced' };
  if (o.fallback) return { view: '2d', reason: `session:${o.fallback}` };
  return { view: '3d', reason: 'default' };
};

export const readSession = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

export const writeSession = (key: string, value: string): void => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the fallback only lasts for this page.
  }
};
