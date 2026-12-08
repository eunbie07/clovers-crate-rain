import { requestExpandedMode } from '@devvit/web/client';
import { twistForDay } from '../shared/engine/rules';
import type { SplashResponse } from '../shared/api';
import { dayNumber, duelHook, latestLine, splashHeadline } from '../shared/social';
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
  twistEl.textContent = `Day ${dayNumber(today)} · ${info.name}`;
}

/**
 * Live Golden Carrot status for the feed card. The static headline ("A real player holds the Golden Carrot.") renders
 * first and is only ever replaced by the concrete one (champion or House score), never hidden.
 */
const showLive = async (): Promise<void> => {
  const res = await fetch('/api/splash');
  if (!res.ok) return;
  const data = (await res.json()) as SplashResponse;
  if (data.type !== 'splash') return;
  const headline = document.getElementById('headline');
  if (headline) headline.textContent = splashHeadline(data.champion);
  const hook = document.getElementById('hook');
  if (hook) hook.textContent = duelHook(data.champion.username);
  const live = document.getElementById('live');
  const count = document.getElementById('live-count');
  const latest = document.getElementById('live-latest');
  if (!live || !count) return;
  const streak = data.streak > 0 ? ` · ${data.streak}-day streak` : '';
  count.textContent = `${data.total.toLocaleString('en-US')} run${data.total === 1 ? '' : 's'} today${streak}`;
  if (latest && data.latest) {
    latest.textContent = latestLine(data.latest.user, data.latest.agoMs);
    latest.classList.remove('hidden');
  }
  live.classList.remove('hidden');
  if (startButton && data.playsLeft <= 0) startButton.textContent = 'See today’s Golden Carrot';
};

void showLive().catch(() => undefined);
