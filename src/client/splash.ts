import { requestExpandedMode } from '@devvit/web/client';
import { twistForDay } from '../shared/engine/rules';
import { TWIST_INFO } from './twists';

const startButton = document.getElementById('start-button');
const twistEl = document.getElementById('twist');

// Must be synchronous inside the click handler (no await before requestExpandedMode).
startButton?.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

if (twistEl) {
  const info = TWIST_INFO[twistForDay(Math.floor(Date.now() / 86_400_000)).id];
  twistEl.textContent = `Today: ${info.name} — ${info.blurb}`;
}
