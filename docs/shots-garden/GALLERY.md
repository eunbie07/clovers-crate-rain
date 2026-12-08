# Submission gallery: which screenshots to use

Checked on Dec 9, 2026 after the beginner pass (commits up to 66c998f). "Current" means: the mochi
Clover and Bramble, r3 rules (three crate kinds; harness day 20796 = Dec 9, Day 2), and scores a
real run could reach. Nothing here was deleted; stale files stay in the folder for history only.

## Approved for the submission gallery (best 6, in order)

Re-shot on Dec 9, 2026, 07:20 to 07:22 KST, on version 0.0.14 (gold chain callout, gold "Sundown x1.5" chip, red
timer under 5 s, HUD label Bonks, thousands separators). One rival everywhere: u/sproutqueen holds the Golden Carrot
with today's house run, 1,130 (her score shows from 3.5 s). r3 day 20796 = Dec 9, Day 2: Lazy Mole Day. Made with
`firstrun.mjs gallery` (shots 1 to 5; `CHAIN_MIN` sets the smallest chain for shot 3, default 3) and
`DAY=20796 feed.mjs` (shot 6). Names and scores are harness stub values, not real players. Each was opened and
checked: no number contradicts another, the HUD says u/sproutqueen as the sheet does, only the three r3 crate
kinds (blueberries, turnip, four-leaf clover) show, zero console errors.
Shots 3 and 4 are one second apart in the same deterministic win (the harness never reached a 3 chain before
Sundown in 4 runs, so the 3+ chain frame is from Sundown).

1. `gallery-1-start-390x844.png`: start sheet, Day 2 Lazy Mole Day, u/sproutqueen holds the Golden Carrot: 1,130.
2. `gallery-2-cue-390x844.png`: a first run, 36.7 s left, Clover 364 vs u/sproutqueen 290, "2 acorns 2.7s" chip
   and the first-run line "Pop now to crack acorns!".
3. `gallery-3-chain-390x844.png`: a "4 chain!" gold callout with the pop burst, 4.0 s left (red timer, gold Sundown
   x1.5 chip), Clover 1,327 vs u/sproutqueen 1,130, Best chain 3 (updates to 4).
4. `gallery-4-sundown-390x844.png`: Sundown x1.5 chip, red 4.5 s timer, a pop burst with a "2 chain!" callout and a
   tall left stack, Clover 839 vs u/sproutqueen 1,130.
5. `gallery-5-result-390x844.png`: You took the Golden Carrot! 1,327 vs u/sproutqueen's 1,130, Best chain 4, streak
   tile "2 days".
6. `feed-400x320.png`: the feed card, Day 2: Lazy Mole Day, u/sproutqueen holds the Golden Carrot: 1,130.

Replaced (kept for history, do not use): `copy-start-user-390x844.png`, `cue-2-390x844.png`,
`pop-chain-390x844.png` (Clover 290 vs Bramble 0 under "You lead by 30"), `pop-sundown-390x844.png`,
`result-win-390x844.png` (all before the fixes; carrot crates, a rival at 0 or a HUD that says Bramble).

Also current (re-shot on the r3 day; those after `cue-1..5-*.png` were not opened in this pass):
`start-sheet-390x844.png`, `copy-start-house-390x844.png`, `full-320x568-*.png`, `cue-1..5-*.png`,
`copy-howto-390x844.png`, `copy-today-390x844.png`, `result-shared-390x844.png`,
`result-lastrun-390x844.png`, `crate-hud-390x844.png`, `feed-320x300.png`, `feed-343x250.png`,
`feed-600x400.png`.

Round 3 QA evidence (not for the gallery; scratch stub, signed in as u/tester who holds the Golden Carrot):
`self-start-390x844.png` (Beat your own record: 1,130), `self-loss-result-320x568.png` (Your record stands,
tile Your record), `feed-self-400x320.png` and `feed-self-320x300.png` (You hold the Golden Carrot: 1,130; button Beat your own 1,130 where it fits; now from `feed.mjs`), `sundown-chip-390x844.png` and
`sundown-chip-320x568.png` (Sound button re-placed under the Sundown chip), `sundown-chip-stale-320x568.png`
(the same with the relayout hook switched off: --top-h stayed 97 px under a 134 px header).

## Do not use

- Old character design or older rules: `midrun-*.png` (blue bib), `cards-*.png`, `first-hint-*.png`,
  `acorn-cue-390x844.png`, `narrow-315.png`, `inset-*.png`, `start-sheet-315x640.png`,
  `ko-390x844-*.png`, `tag-*.png`, `mochi-game-*.png` ("Three Kinds Day" prototype twist),
  `full-r2-390x844-result.png`, `full-r3-390x844-result.png`, `result-plainloss-390x844.png`,
  `copy-lead-*.png`, `copy-pass-*.png` (not re-shot: on the r3 day the stub rival never leads first).
- Offline (browser clock, so Dec 8 r2 with four crate kinds): qa.mjs output `a-*.png`, `b-*.png`,
  `c-*.png`, `d-*.png`, `e-*.png`, `f-*.png`, `start-sheet-offline-390x844.png`, `result-offline-390x844.png`.
- QA evidence, not for the gallery: `loss-*.png` and `copy-result-loss-315x640.png` / `result-loss-390x844.png`
  (rival scores of 9,999 / 2,400 and a 20-character name), `win-*.png`, `fox-hold-*.png`,
  `acorn-*.png`, `day-*.png`, `copy-result-win-*.png` (rival 290: not believable), `crate-play-*.png`
  (half-screen crops), `mochi-bramble*.png` / `mochi-clover*.png` (character sheets).
