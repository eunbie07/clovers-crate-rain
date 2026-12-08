// The garden game's own HUD and cards. Replaces Classic's markup in #app when this game loads
// (same element ids, so the HUD code stays small; the look comes from garden.css).

export const RABBIT_NAME = 'Clover';
export const FOX_NAME = 'Bramble';
export const TITLE = "Clover's Crate Rain";

/** Small crate face for the pictograms (SVG attributes only: the page CSP allows no inline styles). */
const crate = (x: number, y: number, fill: string, s = 14): string =>
  `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${fill}" stroke="#5a3417" stroke-width="2"/>`;
const bunny = (x: number, y: number, k = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="-3" cy="-13" rx="2.2" ry="6" fill="#f2e2cc" stroke="#5a3417" stroke-width="1.5"/><ellipse cx="3" cy="-13" rx="2.2" ry="6" fill="#f2e2cc" stroke="#5a3417" stroke-width="1.5"/><circle cx="0" cy="-4" r="5" fill="#f2e2cc" stroke="#5a3417" stroke-width="1.5"/><ellipse cx="0" cy="4" rx="5.5" ry="5" fill="#6fb6ff" stroke="#5a3417" stroke-width="1.5"/></g>`;

const ICON_FOLLOW = `<svg class="picto" viewBox="0 0 40 40" aria-hidden="true">${crate(13, 2, '#ff8a2a')}<path d="M20 19v5" stroke="#5a3417" stroke-width="2" stroke-dasharray="2 2"/>${bunny(20, 34)}<path d="M6 30h-4M38 30h-4" stroke="#5a3417" stroke-width="2" stroke-linecap="round"/></svg>`;
const ICON_LOCK = `<svg class="picto" viewBox="0 0 40 40" aria-hidden="true"><circle cx="14" cy="10" r="9" fill="#ffe2c4" stroke="#ff7a1a" stroke-width="3"/>${crate(8, 4, '#ff8a2a', 12)}<path d="M14 22v12" stroke="#ff7a1a" stroke-width="2.5" stroke-dasharray="2.5 2"/>${bunny(31, 36)}<path d="M20 25q5 -6 9 -1" fill="none" stroke="#5a3417" stroke-width="2" stroke-linecap="round"/></svg>`;
const ICON_MATCH = `<svg class="picto" viewBox="0 0 40 40" aria-hidden="true">${crate(2, 22, '#5cc05a', 12)}${crate(14, 22, '#5cc05a', 12)}${crate(26, 22, '#5cc05a', 12)}<path d="M8 16l-2-6M20 15v-8M32 16l2-6" stroke="#ffb020" stroke-width="2.5" stroke-linecap="round"/></svg>`;

/** The start card's looping mini demo: the crate follows Clover, locks, he hops aside, it lands (CSS keyframes in garden.css). */
const DEMO_SVG = `<svg class="demo" viewBox="0 0 180 112" role="img" aria-label="Demo: the crate follows Clover, locks onto his column, he hops aside and it lands beside him.">
  <rect x="14" y="24" width="152" height="84" rx="8" fill="#6b4226" stroke="#5a3417" stroke-width="3"/>
  <path d="M65 28v76M115 28v76" stroke="#5a3417" stroke-opacity="0.35" stroke-width="2"/>
  ${crate(22, 84, '#4f86e8', 20)}${crate(72, 84, '#d65aa8', 20)}${crate(122, 84, '#5cc05a', 20)}
  <g class="demo-drop">
    <g class="demo-ring-g"><circle class="demo-ring" cx="90" cy="14" r="12" fill="#fff8e8" stroke-width="3.5"/></g>
    ${crate(81, 5, '#ff8a2a', 18)}
  </g>
  <g class="demo-bunny">${bunny(90, 69, 1.7)}</g>
  <text class="demo-hop" x="0" y="0">Hop!</text>
</svg>`;

export const GARDEN_MARKUP = `
<div id="hud" class="hidden-hud">
  <header id="top">
    <div class="scores">
      <div class="side you"><span class="lbl">${RABBIT_NAME}</span><span id="you-score" class="num">0</span></div>
      <div class="clock">
        <span id="time" class="num">45.0</span>
        <span id="twist-tag" class="tag"></span>
        <span id="volley-mini" class="volley-mini" hidden></span>
      </div>
      <div class="side rival"><span id="rival-name" class="lbl">${FOX_NAME}</span><span id="rival-score" class="num">0</span></div>
    </div>
    <div class="tug" aria-hidden="true"><div id="tug-you" class="tug-you"></div><div id="tug-knob" class="tug-knob"></div></div>
    <div id="laststand" class="laststand" hidden>Sundown <b id="ls-mult">x1.5</b></div>
  </header>
  <div id="bubble" class="bubble" aria-hidden="true" hidden></div>
  <div id="fox-tag" class="fox-tag" aria-hidden="true" hidden><b></b><span></span></div>
  <div id="callouts" class="callouts" aria-live="polite"><div class="callout-slot"></div></div>
  <footer id="bottom">
    <div class="queue">
      <div class="q now"><span class="q-lbl">Now</span><canvas id="q0" width="96" height="96"></canvas></div>
      <div class="q next"><span class="q-lbl">Next</span><div class="q-row"><canvas id="q1" width="72" height="72"></canvas><canvas id="q2" width="72" height="72"></canvas></div></div>
    </div>
    <div class="stats">
      <div>Best chain <b id="best" class="num">0</b></div>
      <div>Combo <b id="combo" class="num">x1</b></div>
      <div>Hits <b id="smashed" class="num">0</b></div>
    </div>
  </footer>
  <button id="mute" class="icon-btn mute-btn" type="button" aria-pressed="true" aria-label="Sound"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path class="snd-on" d="M15.5 9.5q1.8 2.5 0 5M18 7q3.6 5 0 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="snd-off" d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
  <aside id="side-info" class="side-info" aria-hidden="true">
    <p class="si-lbl">Today</p>
    <p id="si-twist" class="si-big"></p>
    <p id="si-rule" class="si-rule"></p>
    <p class="si-lbl">To beat</p>
    <p id="si-rival" class="si-big"></p>
    <p id="si-score" class="si-num num"></p>
    <p class="si-keys">Arrow keys or click</p>
  </aside>
</div>
<section id="card-start" class="card" aria-labelledby="start-title">
  <div class="card-inner">
    ${DEMO_SVG}
    <h1 id="start-title">${TITLE}</h1>
    <p id="start-day" class="day-line"></p>
    <ul class="rules">
      <li>${ICON_FOLLOW}<span>The crate follows ${RABBIT_NAME}.</span></li>
      <li>${ICON_LOCK}<span>When it locks, hop aside!</span></li>
      <li>${ICON_MATCH}<span>Match 3 to burst. Beat <span class="rival-ref">${FOX_NAME}</span>!</span></li>
    </ul>
    <p id="start-twist" class="twist"></p>
    <button id="btn-start" class="btn" type="button">Hop to It</button>
    <p class="hint keys-only">Arrow keys or A and D to hop</p>
    <p class="hint touch-only">Tap a column to hop there</p>
    <p class="hint"><a class="games-link" href="./">All games</a></p>
  </div>
</section>
<section id="card-result" class="card" hidden aria-labelledby="result-title">
  <div class="card-inner">
    <p id="result-kicker" class="kicker"></p>
    <h2 id="result-title"></h2>
    <p id="result-margin" class="margin"></p>
    <div class="result-scores">
      <div><span class="lbl">${RABBIT_NAME}</span><b id="r-you" class="num"></b></div>
      <div><span class="lbl rival-ref">${FOX_NAME}</span><b id="r-rival" class="num"></b></div>
    </div>
    <div class="daily-row">
      <div><span class="lbl">Your best</span><b id="r-best" class="num"></b><span id="r-newbest" class="badge" hidden>New best</span></div>
      <div><span class="lbl">Day streak</span><b id="r-streak" class="num"></b></div>
    </div>
    <ul class="result-stats">
      <li>Best chain <b id="r-chain" class="num"></b></li>
      <li>Acorns popped <b id="r-smashed" class="num"></b></li>
      <li>Acorns in <b id="r-taken" class="num"></b></li>
      <li id="r-bonks-row">Bonks <b id="r-bonks" class="num"></b></li>
      <li id="r-close-row">Close calls <b id="r-close" class="num"></b></li>
    </ul>
    <p id="share-line" class="share-line"></p>
    <div class="result-actions">
      <button id="btn-share" class="btn btn-alt" type="button">Copy result</button>
      <button id="btn-again" class="btn" type="button">Hop again</button>
    </div>
    <p id="r-tomorrow" class="tomorrow"></p>
  </div>
</section>
<section id="card-pause" class="card" hidden aria-labelledby="pause-title">
  <div class="card-inner small">
    <h2 id="pause-title">Nap time</h2>
    <p class="rule">${RABBIT_NAME} is waiting in the planter.</p>
    <button id="btn-resume" class="btn" type="button">Back to the garden</button>
  </div>
</section>`;

/** The daily twists in garden words (same rules as Classic's twists of the day). */
export const GARDEN_TWISTS: Record<string, { name: string; blurb: string }> = {
  classic: { name: 'Sunny Day', blurb: 'Plain rules. Cleanest scores.' },
  rush: { name: 'Mole Day', blurb: 'The soil rises every 6 seconds.' },
  calm: { name: 'Lazy Mole Day', blurb: 'The soil rises every 10 seconds.' },
  heavy: { name: 'Acorn Season', blurb: 'One more acorn per throw.' },
  deepStart: { name: 'Messy Shed', blurb: 'The planter starts four rows full.' },
};
