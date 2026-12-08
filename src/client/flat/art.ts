// Flat art for the 2D view: the feed card's crate tiles (src/client/splash.html, same shapes and
// colours), an acorn block, and the two characters as simple mochi shapes. Markup strings use SVG
// presentation attributes only (the page CSP allows no inline style attributes).
//
// Units: one crate tile is 38 units wide in the character drawings (the splash's scale).

const INK = '#5a3417';

/** Crate tiles by kind: 0 blueberries, 1 turnip, 2 carrot, 3 clover, 4 acorn block. */
export const TILE_SYMBOLS = `
<symbol id="fv-t0" viewBox="0 0 128 128">
  <rect x="6" y="8" width="116" height="114" rx="24" fill="#2a54a8"/>
  <rect x="6" y="4" width="116" height="114" rx="24" fill="#4f86e8" stroke="${INK}" stroke-width="7"/>
  <rect x="20" y="18" width="88" height="68" rx="14" fill="#fff8e8"/>
  <path d="M20 96H108M20 107H108" stroke="#2a54a8" stroke-width="4.5" stroke-linecap="round" opacity=".75"/>
  <g stroke="#2a3f7a" stroke-width="4" stroke-linejoin="round"><circle cx="46" cy="64" r="15" fill="#4f86e8"/><circle cx="80" cy="64" r="15" fill="#3d6ad0"/><circle cx="63" cy="42" r="15" fill="#6fa0ff"/></g>
  <g fill="#24305e"><circle cx="46" cy="64" r="3.2"/><circle cx="80" cy="64" r="3.2"/><circle cx="63" cy="42" r="3.2"/></g>
  <path d="M63 28Q75 18 86 24Q76 34 63 28Z" fill="#5cc05a" stroke="#2b7a2a" stroke-width="3.5" stroke-linejoin="round"/>
</symbol>
<symbol id="fv-t1" viewBox="0 0 128 128">
  <rect x="6" y="8" width="116" height="114" rx="24" fill="#94306e"/>
  <rect x="6" y="4" width="116" height="114" rx="24" fill="#d65aa8" stroke="${INK}" stroke-width="7"/>
  <rect x="20" y="18" width="88" height="68" rx="14" fill="#fff8e8"/>
  <path d="M20 96H108M20 107H108" stroke="#94306e" stroke-width="4.5" stroke-linecap="round" opacity=".75"/>
  <path d="M64 82L58 70H70Z" fill="#fff6ee" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <ellipse cx="64" cy="57" rx="27" ry="23" fill="#fff6ee" stroke="${INK}" stroke-width="4.5"/>
  <path d="M38.5 52Q64 36 89.5 52Q88 40 64 35Q40 40 38.5 52Z" fill="#d65aa8" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M60 36Q50 22 42 24Q46 34 60 38Z M68 36Q78 20 88 24Q82 36 68 38Z" fill="#5cc05a" stroke="#2b7a2a" stroke-width="3.5" stroke-linejoin="round"/>
</symbol>
<symbol id="fv-t2" viewBox="0 0 128 128">
  <rect x="6" y="8" width="116" height="114" rx="24" fill="#b8540c"/>
  <rect x="6" y="4" width="116" height="114" rx="24" fill="#ff8a2a" stroke="${INK}" stroke-width="7"/>
  <rect x="20" y="18" width="88" height="68" rx="14" fill="#fff8e8"/>
  <path d="M20 96H108M20 107H108" stroke="#b8540c" stroke-width="4.5" stroke-linecap="round" opacity=".75"/>
  <path d="M34 36L90 56Q98 60 94 66L46 80Q30 70 34 36Z" transform="rotate(-18 64 56)" fill="#ff8a2a" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>
  <path d="M52 52L60 56M60 62L68 66M70 56L77 60" stroke="#b8540c" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M33 38Q22 28 24 20Q36 22 40 34Q40 24 48 18Q52 28 44 40Z" fill="#5cc05a" stroke="#2b7a2a" stroke-width="3.5" stroke-linejoin="round"/>
</symbol>
<symbol id="fv-t3" viewBox="0 0 128 128">
  <rect x="6" y="8" width="116" height="114" rx="24" fill="#2f7d2e"/>
  <rect x="6" y="4" width="116" height="114" rx="24" fill="#5cc05a" stroke="${INK}" stroke-width="7"/>
  <rect x="20" y="18" width="88" height="68" rx="14" fill="#fff8e8"/>
  <path d="M20 96H108M20 107H108" stroke="#2f7d2e" stroke-width="4.5" stroke-linecap="round" opacity=".75"/>
  <path d="M64 52Q65 72 78 86" fill="none" stroke="#2b7a2a" stroke-width="6" stroke-linecap="round"/><g fill="#7fd35a" stroke="#2b7a2a" stroke-width="4.5" stroke-linejoin="round"><path transform="translate(64 50) rotate(45)" d="M0 0C-5 -5 -17 -9 -17 -20C-17 -29 -6 -31 0 -23C6 -31 17 -29 17 -20C17 -9 5 -5 0 0Z"/><path transform="translate(64 50) rotate(135)" d="M0 0C-5 -5 -17 -9 -17 -20C-17 -29 -6 -31 0 -23C6 -31 17 -29 17 -20C17 -9 5 -5 0 0Z"/><path transform="translate(64 50) rotate(225)" d="M0 0C-5 -5 -17 -9 -17 -20C-17 -29 -6 -31 0 -23C6 -31 17 -29 17 -20C17 -9 5 -5 0 0Z"/><path transform="translate(64 50) rotate(315)" d="M0 0C-5 -5 -17 -9 -17 -20C-17 -29 -6 -31 0 -23C6 -31 17 -29 17 -20C17 -9 5 -5 0 0Z"/></g>
</symbol>
<symbol id="fv-t4" viewBox="0 0 128 128">
  <rect x="6" y="8" width="116" height="114" rx="24" fill="#5e3a1c"/>
  <rect x="6" y="4" width="116" height="114" rx="24" fill="#9a6434" stroke="${INK}" stroke-width="7"/>
  <path d="M22 30L34 20M96 92L106 82M24 96L32 104" stroke="#7a4a22" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="64" cy="70" rx="27" ry="30" fill="#c98a4a" stroke="${INK}" stroke-width="6"/>
  <ellipse cx="55" cy="68" rx="7" ry="12" fill="#e0aa6c"/>
  <path d="M30 58Q64 14 98 58Z" fill="#7a4a22" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M42 48L50 40M56 44L64 36M70 44L78 36" stroke="#5a3417" stroke-width="3.5" stroke-linecap="round" opacity=".6"/>
  <path d="M64 30V18" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
</symbol>
<symbol id="fv-acorn" viewBox="0 0 32 32">
  <ellipse cx="16" cy="19" rx="9" ry="10" fill="#c98a4a" stroke="${INK}" stroke-width="2.2"/>
  <path d="M5 15Q16 2 27 15Z" fill="#7a4a22" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M16 6V2" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
</symbol>
<symbol id="fv-star" viewBox="0 0 20 20">
  <path d="M10 1.5L12.4 7.2L18.5 7.6L13.8 11.5L15.3 17.5L10 14.2L4.7 17.5L6.2 11.5L1.5 7.6L7.6 7.2Z" fill="#ffd23f" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
</symbol>`;

/** Kind index for an engine cell value (colours 0..3, STONE -2 is the acorn block). */
export const tileKind = (v: number): number => (v < 0 ? 4 : Math.min(3, v));

/** A crate: one SVG using a tile symbol (the caller keeps the <use> to swap kinds). */
export const crateMarkup = (kind: number): string => `<svg viewBox="0 0 128 128" aria-hidden="true"><use href="#fv-t${kind}"/></svg>`;

/** Clover's drawing box (feet at 0,0). */
export const CLOVER_BOX = { x: -24, y: -54, w: 48, h: 58 } as const;

/**
 * Clover as a mochi: a soft white ball, a little wider at the bottom, with long rounded ears, big
 * glossy eyes set wide and low, a tiny pink nose, blush, a blue bib and two nub feet. Groups the
 * view animates (SVG transform attributes): .ear-l / .ear-r (pivot at the ear base), .eyes (blink,
 * glance), and one eye state shown at a time: .e-open, .e-wide, .e-happy, .e-x; .stars for a daze.
 */
export const CLOVER_SVG = `<svg class="fv-char" viewBox="${CLOVER_BOX.x} ${CLOVER_BOX.y} ${CLOVER_BOX.w} ${CLOVER_BOX.h}" aria-hidden="true">
  <ellipse cx="0" cy="1" rx="15" ry="2.6" fill="#3a2410" opacity=".22"/>
  <g class="cl-body">
    <g class="ear-l"><path d="M-9.5 -22Q-14 -40 -10 -48Q-5 -52 -3.5 -44Q-2 -34 -4 -22Z" fill="#fff6ee" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M-8.4 -26Q-10.5 -38 -8.6 -44.5Q-6.4 -46 -5.8 -41Q-5 -33 -6 -26Z" fill="#ffb3c4"/></g>
    <g class="ear-r"><path d="M9.5 -22Q14 -40 10 -48Q5 -52 3.5 -44Q2 -34 4 -22Z" fill="#fff6ee" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.4 -26Q10.5 -38 8.6 -44.5Q6.4 -46 5.8 -41Q5 -33 6 -26Z" fill="#ffb3c4"/></g>
    <ellipse cx="-7" cy="-0.6" rx="4.6" ry="2.3" fill="#fff6ee" stroke="${INK}" stroke-width="1.6"/>
    <ellipse cx="7" cy="-0.6" rx="4.6" ry="2.3" fill="#fff6ee" stroke="${INK}" stroke-width="1.6"/>
    <path d="M-15.5 -3.5Q-17.5 -27 0 -27.5Q17.5 -27 15.5 -3.5Q15 0 0 0.4Q-15 0 -15.5 -3.5Z" fill="#fff6ee" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M-7.5 -7.6Q0 -9 7.5 -7.6L7 -1.8Q0 -0.6 -7 -1.8Z" fill="#4f86e8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="-4.6" cy="-6.2" r="1" fill="#ffd23f"/><circle cx="4.6" cy="-6.2" r="1" fill="#ffd23f"/>
    <ellipse cx="-11" cy="-11.2" rx="2.6" ry="1.5" fill="#ffb3c4" opacity=".9"/>
    <ellipse cx="11" cy="-11.2" rx="2.6" ry="1.5" fill="#ffb3c4" opacity=".9"/>
    <path d="M-1.3 -12.6h2.6l-1.3 1.5Z" fill="#e0607a" stroke="#e0607a" stroke-width=".6" stroke-linejoin="round"/>
    <g class="eyes">
      <g class="e-open"><ellipse cx="-6.6" cy="-15" rx="2.9" ry="3.5" fill="#2b1a0f"/><ellipse cx="6.6" cy="-15" rx="2.9" ry="3.5" fill="#2b1a0f"/><circle cx="-7.5" cy="-16.4" r="1.15" fill="#fff"/><circle cx="5.7" cy="-16.4" r="1.15" fill="#fff"/><circle cx="-5.6" cy="-13.6" r=".55" fill="#fff"/><circle cx="7.6" cy="-13.6" r=".55" fill="#fff"/></g>
      <g class="e-wide" opacity="0"><circle cx="-6.6" cy="-15.4" r="4.1" fill="#fff" stroke="${INK}" stroke-width="1.2"/><circle cx="6.6" cy="-15.4" r="4.1" fill="#fff" stroke="${INK}" stroke-width="1.2"/><circle cx="-6.6" cy="-15" r="2.1" fill="#2b1a0f"/><circle cx="6.6" cy="-15" r="2.1" fill="#2b1a0f"/><circle cx="-7.2" cy="-15.7" r=".7" fill="#fff"/><circle cx="6" cy="-15.7" r=".7" fill="#fff"/></g>
      <g class="e-happy" opacity="0" fill="none" stroke="#2b1a0f" stroke-width="1.9" stroke-linecap="round"><path d="M-9.6 -14Q-6.6 -18.6 -3.6 -14"/><path d="M3.6 -14Q6.6 -18.6 9.6 -14"/></g>
      <g class="e-x" opacity="0" fill="none" stroke="#2b1a0f" stroke-width="1.8" stroke-linecap="round"><path d="M-9 -17.5L-4.2 -12.7M-4.2 -17.5L-9 -12.7"/><path d="M4.2 -17.5L9 -12.7M9 -17.5L4.2 -12.7"/><path d="M-2.2 -6.6q2.2 -1.6 4.4 0" stroke-width="1.3"/></g>
    </g>
    <g class="stars" opacity="0"><use href="#fv-star" x="-16" y="-34" width="8" height="8"/><use href="#fv-star" x="8" y="-36" width="7" height="7"/><use href="#fv-star" x="-3" y="-39" width="6" height="6"/></g>
  </g>
</svg>`;

/** Bramble's drawing box (sitting point at 0,0, the top of the post). */
export const FOX_BOX = { x: -34, y: -50, w: 72, h: 54 } as const;

/**
 * Bramble as a mochi: an orange rounded triangle (wide at the ears, a soft chin) with dark-tipped
 * ears, a cream lower face, the same eyes with slanted smug brows, a white-tipped tail peeking
 * behind. Animated groups: .fx-body (lean), .fx-acorn (held beside him, never over his face),
 * .eyes with .e-open / .e-happy.
 */
export const FOX_SVG = `<svg class="fv-char" viewBox="${FOX_BOX.x} ${FOX_BOX.y} ${FOX_BOX.w} ${FOX_BOX.h}" aria-hidden="true">
  <ellipse cx="0" cy="1" rx="15" ry="2.6" fill="#3a2410" opacity=".22"/>
  <g class="fx-body">
    <path d="M10 -6Q30 -2 33 -18Q34 -28 27 -32Q27 -20 18 -16Q12 -14 8 -14Z" fill="#f07a1c" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M27 -32Q34 -28 33 -18Q30 -22 29 -26Q28 -30 27 -32Z" fill="#fff6ee" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M-16 -30L-15 -46Q-14 -49 -11 -47L-4 -36Z" fill="#f07a1c" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16 -30L15 -46Q14 -49 11 -47L4 -36Z" fill="#f07a1c" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M-15.4 -41L-15 -46Q-14 -49 -11 -47L-9.6 -44.8Z M15.4 -41L15 -46Q14 -49 11 -47L9.6 -44.8Z" fill="#3a2410"/>
    <path d="M-19 -32Q-20 -38 -13 -38H13Q20 -38 19 -32Q17 -16 4 -2Q0 1 -4 -2Q-17 -16 -19 -32Z" fill="#f07a1c" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M-12.5 -19Q-6 -16 0 -18Q6 -16 12.5 -19Q9 -9 3.4 -3Q0 -0.6 -3.4 -3Q-9 -9 -12.5 -19Z" fill="#fff6ee"/>
    <path d="M-1.8 -8.6h3.6l-1.8 2.2Z" fill="#2b1a0f" stroke="#2b1a0f" stroke-width="1" stroke-linejoin="round"/>
    <ellipse cx="-11.5" cy="-16.5" rx="2.2" ry="1.3" fill="#ff9e7a" opacity=".85"/>
    <ellipse cx="11.5" cy="-16.5" rx="2.2" ry="1.3" fill="#ff9e7a" opacity=".85"/>
    <g class="eyes">
      <g class="e-open"><ellipse cx="-6.4" cy="-24.4" rx="2.5" ry="3" fill="#2b1a0f"/><ellipse cx="6.4" cy="-24.4" rx="2.5" ry="3" fill="#2b1a0f"/><circle cx="-7.2" cy="-25.6" r="1" fill="#fff"/><circle cx="5.6" cy="-25.6" r="1" fill="#fff"/></g>
      <g class="e-happy" opacity="0" fill="none" stroke="#2b1a0f" stroke-width="1.8" stroke-linecap="round"><path d="M-9 -23.4Q-6.4 -27.4 -3.8 -23.4"/><path d="M3.8 -23.4Q6.4 -27.4 9 -23.4"/></g>
    </g>
    <path class="brows" d="M-10.5 -30.6L-3.4 -28.4M10.5 -30.6L3.4 -28.4" stroke="${INK}" stroke-width="1.9" stroke-linecap="round"/>
    <path d="M-3 -12.6Q0 -11 4.2 -13.4" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>
  </g>
  <g class="fx-acorn">
    <ellipse cx="-24" cy="-8" rx="3.6" ry="2.6" fill="#f07a1c" stroke="${INK}" stroke-width="1.4"/>
    <use href="#fv-acorn" x="-31" y="-22" width="13" height="13"/>
  </g>
</svg>`;

/** A small mole for Mole Day rises (pokes up from the soil). */
export const MOLE_SVG = `<svg viewBox="-14 -16 28 18" aria-hidden="true">
  <path d="M-11 2Q-12 -14 0 -14Q12 -14 11 2Z" fill="#7a5a48" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
  <circle cx="-4" cy="-8" r="1.3" fill="#2b1a0f"/><circle cx="4" cy="-8" r="1.3" fill="#2b1a0f"/>
  <ellipse cx="0" cy="-4.6" rx="3.4" ry="2.4" fill="#ff9eb5" stroke="${INK}" stroke-width="1.2"/>
</svg>`;

/** Background hills, ground and a picket fence (stretched to the view width). */
export const HILLS_SVG = `<svg class="fv-hills" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
  <ellipse cx="70" cy="118" rx="260" ry="70" fill="#b5e693"/>
  <ellipse cx="330" cy="112" rx="230" ry="56" fill="#9bdc78"/>
</svg>`;

/** A round flat tree for the hills on wide screens. */
export const TREE_SVG = `<svg viewBox="0 0 60 80" aria-hidden="true">
  <path d="M27 50h6l2 30h-10Z" fill="#a8743f" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="30" cy="30" r="24" fill="#5cc05a" stroke="${INK}" stroke-width="2.2"/>
  <circle cx="21" cy="22" r="8" fill="#7fd35a"/>
  <circle cx="40" cy="38" r="3" fill="#ff8fb3"/><circle cx="18" cy="40" r="2.6" fill="#ffd23f"/><circle cx="36" cy="16" r="2.4" fill="#ff8fb3"/>
</svg>`;
