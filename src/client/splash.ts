import { requestExpandedMode } from '@devvit/web/client';
import { twistForDay } from '../shared/engine/rules';
import { HOUSE_NAME, type SplashResponse } from '../shared/api';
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
  // The card's one rule line states the hook (the twist name stays above it; its blurb is on the start sheet).
  const ruleEl = document.getElementById('rule');
  if (ruleEl) ruleEl.textContent = 'Crates chase you. Hop away.';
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
    // A Reddit user reads as "u/name" (as on the start sheet); the House is Bramble the fox.
    const user = data.champion.username;
    // The viewer who holds it reads "You hold", not their own name.
    const name = data.self ? 'You' : user === HOUSE_NAME ? displayName(user) : `u/${user}`;
    holder.textContent = name;
    holder.title = name;
    holder.classList.remove('hidden');
    text.textContent = ` ${data.self ? 'hold' : 'holds'} the Golden Carrot: ${data.champion.score.toLocaleString('en-US')}`;
  }
  if (startButton && data.playsLeft <= 0) startButton.textContent = 'See the Golden Carrot';
  else if (startButton && data.self) await challenge(startButton, `Beat your own ${data.champion.score.toLocaleString('en-US')}`);
  else if (startButton && data.champion.username !== HOUSE_NAME) await challenge(startButton, `Beat u/${data.champion.username}`);
};

/** A real holder: the button names them when that fits (no wider than 60% of the row, nothing else cut), else stays "Start hopping". */
const challenge = async (btn: HTMLElement, text: string): Promise<void> => {
  await document.fonts.ready;
  const row = btn.parentElement;
  const cut = (): number =>
    [...document.querySelectorAll<HTMLElement>('.twist, .rule')].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
  const before = cut();
  const old = btn.textContent;
  btn.textContent = text;
  if (!row || btn.offsetWidth > row.clientWidth * 0.6 || cut() > before) btn.textContent = old;
};

void showLive().catch(() => undefined);
