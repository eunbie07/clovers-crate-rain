import { requestExpandedMode } from '@devvit/web/client';
import { twistForDay } from '../shared/engine/rules';
import type { SplashResponse } from '../shared/api';
import { dayNumber, displayName } from '../shared/social';
import { TWIST_INFO } from './twists';

const startButton = document.getElementById('start-button');
const twistEl = document.getElementById('twist');

// Must be synchronous inside the click handler (no await before requestExpandedMode).
startButton?.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

const today = Math.floor(Date.now() / 86_400_000);
if (twistEl) {
  const info = TWIST_INFO[twistForDay(today).id];
  twistEl.textContent = `Day ${dayNumber(today)}: ${info.name}`;
}

/**
 * Live Golden Carrot line for the feed card. The generic line renders first and is only ever replaced by the concrete
 * one (champion or House score). The holder name sits in its own span so a long username ellipsizes on one line.
 */
const showLive = async (): Promise<void> => {
  const res = await fetch('/api/splash');
  if (!res.ok) return;
  const data = (await res.json()) as SplashResponse;
  if (data.type !== 'splash') return;
  const holder = document.getElementById('holder');
  const text = document.getElementById('headline-text');
  if (holder && text) {
    const name = displayName(data.champion.username);
    holder.textContent = name;
    holder.title = name;
    holder.classList.remove('hidden');
    text.textContent = ` holds the Golden Carrot with ${data.champion.score.toLocaleString('en-US')}. Beat it in 45 seconds.`;
  }
  if (startButton && data.playsLeft <= 0) startButton.textContent = 'See today’s Golden Carrot';
};

void showLive().catch(() => undefined);
