import { requestExpandedMode } from '@devvit/web/client';
import { twistForDay } from '../shared/engine/rules';
import { HOUSE_NAME, type SplashResponse } from '../shared/api';
import { dayNumber } from '../shared/social';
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
  twistEl.textContent = `Day #${dayNumber(today)} · ${info.name}`;
}

/** Live throne status for the feed card. Text skeleton renders first; this fills in when it lands. */
const showLive = async (): Promise<void> => {
  const res = await fetch('/api/splash');
  if (!res.ok) return;
  const data = (await res.json()) as SplashResponse;
  if (data.type !== 'splash') return;
  const live = document.getElementById('live');
  const champ = document.getElementById('live-champ');
  const count = document.getElementById('live-count');
  if (!live || !champ || !count) return;
  const name = data.champion.username === HOUSE_NAME ? HOUSE_NAME : `u/${data.champion.username}`;
  champ.textContent = `👑 ${name} · ${data.champion.score.toLocaleString('en-US')} pts`;
  const streak = data.streak > 0 ? ` · 🔥 ${data.streak}-day streak` : '';
  count.textContent = `⚔️ ${data.total.toLocaleString('en-US')} siege${data.total === 1 ? '' : 's'} today${streak}`;
  live.classList.remove('hidden');
  if (startButton && data.playsLeft <= 0) startButton.textContent = 'See today’s throne';
};

void showLive().catch(() => undefined);
