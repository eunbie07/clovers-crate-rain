# R8: Fun review from a puzzle/arcade designer

Reviewer stance: veteran puzzle/arcade designer. The question is whether this is fun, not whether it is correct. Date: 2026-12-07 (Day 1 is live). Feature freeze: 2026-12-08 14:00 KST.

## Evidence I gathered

- Read: README, `src/shared/engine/{rules,game,timeline}.ts`, `src/shared/{twists,goal}.ts`, `src/shared/gen/{bot,openings}.ts`, `tools/house-bot-eval.ts`, `src/client/scenes/Play.ts`, `src/client/audio.ts`, the result card code in `src/client/game.ts`, `docs/submission/demo-events.json`, and screenshots 01 to 06.
- `tools/house-bot-eval.ts 60` with shipped tuning: house mean 684 to 854 by twist. Win rates averaged over twists: A (1-ply, 1.2 s) 59% with 9% KO, B (newcomer) 41% with 22% KO, C (2-ply, 1.0 s) 93% with 1% KO. 3.37 volleys per game, 1.67 of them in the second half.
- A throwaway probe (2-ply bot vs the house ghost, classic rules, 60 seeds; it lives in the scratchpad and is not in the repo):

| think/move | mean score | boulders landed/game | smashed/game | share of points from 1-step pops | share from 3+ chains | resolutions that were 3+ chains |
|---|---|---|---|---|---|---|
| 600 ms | 1533 | 0.60 | 7.48 | 57% | 23% | 6% |
| 1000 ms | 1069 | 1.07 | 6.95 | 47% | 29% | 8% |
| 1500 ms | 812 | 2.33 | 5.58 | 38% | 42% | 13% |
| 2000 ms | 644 | 4.00 | 3.80 | 38% | 45% | 15% |

- The demo run (`demo-events.json`, 2123 vs 816): the only chain longer than 2 is the scripted opening 5-chain at t = 2.02 to 3.02 s, worth 493 points (23% of the run). Every later resolution is 1 or 2 steps. In all 4 volleys, `stonesBlocked` fires on the same timestamp as the first pop after `attackIncoming` (8140, 21838, 29978, 39160), and no boulder ever lands.
- Screenshot 03/06 at 23.5 s: the stack is 4 rows tall out of 10, and the top 60% of the well is empty.

## Scores

### 1. Core loop moment to moment: 3/5
- Good: one tap per piece, no rotation, and a 3-piece preview (`game.ts:64`) make it readable right away. The crests have both shape and color (01-start-card). The chain multiplier table `[1, 1.8, 2.8, 4, 5.5]` (`rules.ts:43`) pays a lot for planning: a 5-chain of 3-gem groups is worth about 453 points against about 30 for a single match.
- Bad: tempo beats planning. Score is close to linear in tap speed (1533 at 600 ms per move, 644 at 2000 ms). The combo (`game.ts:212-213`, 2 s window, +0.15 per stack up to x1.60) adds to every quick match whether you planned anything or not. At a realistic 1 s pace, only 8% of resolutions are 3+ chains. In 45 s with a rise every 7 s, a human rarely has time to build one, so the expressive skill (chain building) loses to the mechanical one (tap fast, match greedily). The demo shows this exactly: after the free opening chain, nothing longer than 2.
- Readability problem: the combo bar refills from the end of the last resolution (`Play.ts:1218-1226`), but nothing tells you that the combo is earned by starting the next match. It reads as decoration.

### 2. Tension curve over 45 s: 2/5
- Nothing escalates. `riseIntervalMs` stays at 7000 for the whole run (`rules.ts:48`), the multipliers never change, and the volley cadence is flat (cooldown 6 s, `rules.ts:54`). The only late-game signal is the timer turning red under 10 s (`Play.ts:1168`).
- The climax is backwards. The biggest moment is the hinted opening chain at about 2 to 3 s (`openings.ts:3`: "Following hintMoves ... yields a chain of >= 3"). After that the run trails off.
- There's a dead zone from roughly 10 to 35 s for anyone competent: the stack sits around 4 rows (screenshot 03), danger (`Play.ts:1134`, top two rows) never triggers, and volleys are smashed on contact.

### 3. Feedback and juice: 3/5
- What's there and works: punch-then-implode bursts plus sparks (`Play.ts:856-895`), a shockwave ring that grows with step (`:898`), a "N CHAIN!" banner that grows and changes color up to 84 px (`:936-980`), pop pitch rising a whole step per chain step (`audio.ts:67-70`), a score punch (`:841-845`), boulder flight and shard return (`:1010-1064`), and danger glow/crack/tremble (`:1129-1156`). That's a solid base.
- Gaps:
  - Shake starts only at step 3 and is tiny: 0.006 at step 3 (`:847`). A rise shakes 0.003 (`:1001`), about the same as a 3-chain, so a chore feels as big as a reward.
  - There's no sound when a combo stack increments. Pips just change color (`:1225`).
  - No bass layer or impact on big chains, so a 5-chain sounds like five small pops.
  - Taking the lead from the ghost gets no callout at all. That's the most dramatic event in a duel, and the tug bar just drifts (`:1177-1181`, eased 0.12 per frame).

### 4. Opponent feel: 2/5
- The ghost is a number on the right of the tug bar (`Play.ts:1183`) plus about 3.4 volleys per game. You never see *it* chain: its 2+ chains only show up as score ticks and, later, a 2 to 4 boulder volley.
- The volleys don't threaten anyone. Each popped crest smashes one boulder (`game.ts:176-184`), so any single 3-match clears a 2 or 3 stone volley. Only 1.07 boulders land per game at 1 s pace, and 0 in the demo. The house ghost thinks 5 s per move (`bot.ts:14`), which reads as an idle bot, not a rival.
- There's no counterplay: your chains never touch the ghost. It's a parallel score race with a weak nuisance, not a duel.
- What does work is the concept itself. "Your run becomes tomorrow's ghost" is a strong pitch.

### 5. Replay pull, 3 tries a day: 3/5
- Same seed means the same opening and piece order (README:23), so a second try lets you apply what you learned. That's a good "one more" driver, and the start button shows plays left (`game.ts:349,362`).
- The result card (`game.ts:192-228`) shows score vs ghost, best chain, and boulders smashed, but not the margin ("lost by 84"), not when you took or lost the lead, and not a concrete target for the next try. A near-miss loss and a blowout loss feel the same.

### 6. Daily hook: 3/5
- Champion-as-ghost, the throne log, the crown flair (README:37-39), streaks, and a daily goal (`goal.ts:10-16`) are the right ingredients.
- The twists are mild parameter nudges (`rules.ts:65-71`). "Three Banners" (calm) is just easier, and nobody will feel "Heavy Boulders" because boulders get smashed anyway.
- Old Garran falls to an attentive player 93% of the time (eval C). Once a fast tapper takes the throne at about 1500 to 2000, casual players (proxy A mean 757) can't get near it and have nothing to chase except the goal. The throne becomes a single wall rather than a ladder.

### 7. First 30 seconds for a judge who plays once: 4/5
- Strong: the start card is clear (01), and the hinted move gives a guaranteed 3+ chain within 3 s. The demo gets 5 CHAIN! and 493 points by t = 3.0. That's the best first impression in the game. The pre-warned first volley with its "Pop now!" band (`Play.ts:1187-1209`) teaches the boulder rule.
- Weak: by second 15 to 30 the judge is matching greedily on a low board, and the boulder threat is gone before they understand it. If they play once, they remember the opening, not the duel.

## Top 6 changes, ranked by fun per hour

Determinism and validation guardrails:
- Items 1 to 4 are client-only display changes, with zero engine or server risk.
- Items 5 and 6 change engine rules. Day 1 is live and `validateTimeline` checks `ver === rules.ver` (`timeline.ts:47`), so engine changes must be **day-gated**. Bump `RULES_VERSION` to `'r3'` only for `dayIndex >= TWIST_LAUNCH_DAY_INDEX + 2` (Dec 9), so today's throne and tomorrow's post keep r2. Rerun `tools/house-bot-eval.ts` and the unit tests before shipping either one.

### 1. Lead-change callouts (about 40 min, client only)
- In `Play.ts` `updateHud` (around lines 1172-1183), keep `private lead = 0` (sign of `s.score - this.ghostScore`). When it flips to positive, call `this.banner('YOU LEAD!', '#ffe08a')` plus a short rising 3-note `sfx` (523/659/784 Hz, 0.08 s each), and pulse the knob scale to 1.4 over 200 ms.
- When it flips to negative: `banner('<ghostName> LEADS', '#ff7a6e')` with a low 2-note sting (220 to 165 Hz).
- When `|diff| < 0.08 * max(score, ghost)` and `t > 30000`, pulse the tug bar border red at about 6 Hz and show "NECK AND NECK".
- Why it's first: this creates the duel's peaks for free, since the ghost's score already moves over time.

### 2. Make chains hit harder (about 45 min, client only)
- `Play.ts:847`: shake from step 2, `shake(90 + 30*step, 0.003 + 0.0025*min(step,6))`, so step 3 = 0.0105 and step 5 = 0.0155. Drop rise shake (`:1001`) to 0.0015 so chores feel smaller than rewards.
- `audio.ts`: add `thump: (step) => tone(80, 0.18 + 0.03*step, 'sine', 0.22, 0, 45)` and call it in `onPop` when step ≥ 3. Add `comboUp: (n) => tone(523 * 2**(n*4/12), 0.07, 'triangle', 0.08)` and fire it when `e.comboStacks` rises (track the previous value in `handle`, `:723-726`). Pop each pip to 1.5 scale over 120 ms.
- Sparks per crest: `count = stone ? 4 : 6 + 2*min(step,5)` (`:870`), and pass the step into `burst`.
- For step ≥ 4: `this.cameras.main.flash(90, 255, 224, 138)` when `!reduceMotion`.

### 3. Show the ghost playing (about 60 min, client only)
- In the ghost-event loop at `Play.ts:1173`, for each event with `chain >= 2`, add a floater under the ghost score: `${ghostName} ${chain} CHAIN +${gain}` (gain = `scoreAfter - previous`), in red, size `18 + 3*chain`. For `chain >= 3`, add a small tug-knob jolt toward the player (x −6 px, 120 ms, yoyo).
- Make the volley pre-warning name its source: "Garran's 3-chain → 3 boulders" in `bandText` (`:1206`). Look up the triggering ghost event by matching `arriveT` (or carry the chain in `Attack`; that's a display field only, but leave the engine alone and compute it client-side from `this.today.ghost.events`).
- Why: the ghost becomes a visible person who did something, not a number.

### 4. Make the result card about the next try (about 45 min, client only)
- `game.ts` `showResult` (around `:192-228`) gets four additions:
  1. A margin line: "Lost by 84. One 3-chain is worth ~170." or "Won by 1,307."
  2. Lead time: "You led from 6.2 s". Record the first lead-flip time from item 1 into `PlayResult`.
  3. Best of today: "Today's best: 1,412 (try 2 of 3)", stored per day in `writeStore`.
  4. The button label becomes `Siege again, ${playsLeft} left, beat ${ghostScore}`.
- Why: it turns a loss into a specific, reachable target, which is what drives "one more".

### 5. Last Stand: a climax in the final 10 s (about 90 min, engine, day-gated r3)
- Add `lastStandMs: 10000` and `lastStandMultHundredths: 150` to `Rules`.
- In `applyStep` (`game.ts:162`): `gained = stepScore(...)`, then if `t >= durationMs - lastStandMs`, set `gained = Math.round(gained * 150 / 100)`. This stays integer and deterministic.
- Also add `riseIntervalLateMs: 4500`, applied when scheduling `nextRiseT` past 30000 (`game.ts:241`).
- **Must also** multiply `maxResolutionGain` and `maxScore` (`timeline.ts:15-41`) by 1.5, or legitimate late runs fail `score gain too large`.
- Client: at `t >= 35000` show a "LAST STAND ×1.5" banner, a heartbeat `tone(60, 0.12)` every 1000 ms, and a pulsing red vignette.
- Why: it gives the run a real final act, makes comebacks possible, and the house ghost (same rules) gets the same boost, so it stays fair.
- Target for the eval: proxy A win rate stays between 50 and 65%.

### 6. Make boulders a real threat that chains answer (about 2 h, engine, day-gated r3)
- `game.ts:176`: replace `let left = step.popped.length` with `let left = res.step` (one smash per chain step, not per crest). Put it behind a rules flag `smashPerStep: true`.
- Retune `attackStones: [0, 0, 2, 3, 5]` and `attackCountdownMs: 3500`.
- With this, a plain match smashes 1, a 2-chain 3 (1+2), and a 3-chain 6. Survival now rewards the chain building the score table already favors, and the ghost finally threatens.
- Targets for the probe/eval (2-ply at 1.0 s): about 3 to 4 boulders landed per game (now 1.07), proxy B KO ≤ 25% (now 22%), proxy A win 50 to 60%. If B KO overshoots, raise `attackGraceMs` from 8000 to 10000.
- Server validation is unaffected: attacks are never in the timeline, and `validateTimeline` doesn't model them.

## Not in the top 6, but worth a note

- The desktop layout (06) leaves the left panel about 70% empty. Put the ghost's chain feed from item 3 there.
- The hint shows on every try. After the first ranked run of the day, consider hiding it so tries 2 and 3 feel like your own skill.
- Twist "Three Banners" is a pure difficulty reduction. A future twist that changes *what* is good (for example, "chains of 3+ score ×2, single pops ×0.5") would create a daily strategy shift. That's post-freeze.
- For a throne ladder (post-freeze), give each player a ghost near their level, not always the champion. Today only the champion is fought, so the throne becomes a wall for casual players.

## Pre-commitment check

Before reading anything, I predicted four things:
1. Tempo would dominate chains. Confirmed: the score vs think-time table.
2. The attack/defense would be too lenient. Confirmed: 1.07 boulders land per game, and 0 in the demo.
3. The tension curve would be flat. Confirmed: the rules are constant across the 45 s.
4. The ghost would have no presence. Confirmed: it's score text only.

I was wrong to expect weak first-30-seconds onboarding. The hinted opening chain is the best-designed moment in the game.
