# Player-visible copy: inventory, before and after

Rules applied: one idea per string; start sheet at most 4 text items above the button; HUD labels
one word; callouts at most 2 words; how-to is 3 short lines led by crate icons; pause and failure
cards one sentence plus one button; twist blurbs at most 6 words; thread comments one line each; no
sentence explains what an icon or number already shows. Kept on purpose (needed once a day): runs
left, who holds the Golden Carrot and their score, today's twist. The result tiles (best chain,
rank, streak) belong to the characters pass and are not listed here.

Word counts are per screen, counting every visible string (names and numbers count as one word).

## Feed card (splash.html / splash.ts)

Crate art (r3 days, from Dec 9): three kinds spawn, shown as blueberries, turnip and four-leaf
clover (engine kind 2 is drawn as the clover, not the carrot; display only). The feed card, the
how-to icons, the 3D crates and the Now/Next icons show only these three. r2 days keep four.

| Item | Before | After |
|---|---|---|
| Headline, before data | Someone holds the Golden Carrot. Beat their score in 45 seconds. | Take the Golden Carrot in 45 seconds. |
| Headline, live | u/X holds the Golden Carrot with 850. Beat it in 45 seconds. | u/X holds the Golden Carrot: 850 |
| Headline, you hold the carrot | u/you holds the Golden Carrot: 850 | You hold the Golden Carrot: 850 |
| Twist line | Day 3: Mole Day | (same), with one plain line under it: Crates chase you. Hop away. (the twist blurb moved to the start sheet only) |
| Button, out of runs | See today's Golden Carrot | See the Golden Carrot |
| Button, a player holds the carrot | Start hopping | Beat u/X (only when it fits: at most 60% of the row and nothing else cut; else Start hopping) |
| Button, you hold the carrot | Beat u/X (your own name) | Beat your own 1,130 (same fit rule) |
| Words on card (live) | 20 | 14 |

## Start sheet (game.html, game.ts showStartInfo / applyToday)

| Item | Before | After |
|---|---|---|
| Day chip | Day 3: Sunny Day | (same), with today's rule as one plain line under it (the twist blurb) |
| Control line (new, always visible, above Start) | (none: inside How to play) | Crates chase you. Tap to hop away. Match 3. |
| Title | Clover's Crate Rain | (same) |
| Holder line, fox | Beat Bramble the fox's 850 in 45 seconds | Bramble holds the Golden Carrot: 850 ("Be the first to take it." removed for the rule and control lines) |
| Holder line, player | Beat u/X's 850 in 45 seconds | [Snoovatar or initial] u/X holds the Golden Carrot: 850 (name and "holds the Golden Carrot: 850" are each kept whole: a wrap only falls between them) |
| Holder line, you hold it | [Snoovatar] u/you holds the Golden Carrot: 850 | Beat your own record: 850 (no avatar; "took it from" line left out when you raised your own record) |
| Button | Start hopping (3 left) | (same: runs left); Loading... (disabled) until the 3D garden is ready |
| Streak | Your streak Day 2 (best 4) | Streak 2 (best 4) |
| Runs today | 12 runs today | (same) |
| Logged out | Unranked Sign in to compete | Unranked Sign in |
| Offline | Offline practice, not ranked Retry | Offline practice Retry |
| Retry button | Retry connection / Connecting... | Retry / Connecting... |
| Still offline | Still offline. You can keep practicing and try again in a bit. | Still offline. |
| Out of runs | No runs left today. Come back tomorrow. | No ranked runs left. Back tomorrow. (the button reads Practice (unranked): practice runs send nothing) |
| New day | A new day started. Here's today's board. | New day, new garden. |
| Credit | by u/X · launched Dec 8, 2026 | by u/X |
| Words, closed sheet (player rival) | 30 | 24 |

Text items above the button: day chip, title, holder line (plus the message line only when
there is one): 3 to 4.

### How to play pane (start sheet and result card)

| Before (start sheet) | After (both cards) |
|---|---|
| Tap a column to hop. You have 45 seconds. | [blue crate] Tap a column to hop. |
| The next crate follows you, locks onto your column and drops: hop away. | [turnip crate] The crate follows you, then drops. (was an orange carrot crate: r3 days have no carrot crates) |
| Match 3 touching crates to pop them. Falls can chain. | [three clover crates] Match 3 to pop. Pops chain. |
| (none) | [carrot crate] Overflow runs still rank, but can't take the Golden Carrot. (added Dec 9: a "Planter overflowed" run enters the leaderboard but never takes the Carrot, so #1 and the holder can differ) |
| The rival's chains become acorns. Your pops crack them. (r3: ...1, then 2, then 3 as your chain grows.) | (removed: the fox tag and callouts say it in play) |
| Sundown, the last 10 seconds: every pop scores x1.5. | (removed: the Sundown banner says it in play) |
| Same garden for everyone. You race their real hops. | (removed) |
| Bugs? Post them in Garden Gossip. | Bugs? Post in Garden Gossip. |
| Words: 69 (start), 63 (result) | 30 (start), 25 (result) |

### Today pane

| Before | After |
|---|---|
| Mole Day: A mole pushes the soil up every 6 seconds. | (removed: the rule now shows under the day chip) |
| Today's goal: Make a 3 chain | Goal: Make a 3 chain |
| u/X took the Golden Carrot from u/Y. | u/X took it from u/Y. |
| Yesterday: u/X held the Golden Carrot with 1,234 | Yesterday: u/X, 1,234 |
| Words: 33 | 20 |

### Daily goal (src/shared/goal.ts; r3 days from 2026-12-09, r2 days keep theirs)

| r2 | r3 |
|---|---|
| Make a 4-chain | (same) |
| Make two 3+ chains | Make a 3-chain and reach 800 pts |
| Reach 600 pts | Reach 900 pts |
| Never let a column reach the danger zone | Spend under 5s in the danger zone |
| Hit a ×1.30 combo or more | Get 2 combos |

## Twists (src/shared/twists.ts, garden/markup.ts GARDEN_TWISTS; ids unchanged)

| Id | Before | After |
|---|---|---|
| classic | Sunny Day: Plain rules, no extras. The cleanest scores. | Sunny Day: Plain rules. Cleanest scores. |
| rush | Mole Day: A mole pushes the soil up every 6 seconds. | (removed: the rule now shows under the day chip) |
| calm | Three Veg Day: Only three kinds of veg, so matches come easier. | Three Kinds Day: Three crate kinds: easier matches. |
| heavy | Acorn Season: Each throw has one more acorn in it. | Acorn Season: One more acorn per throw. |
| deepStart | Messy Shed: The planter starts four rows full. | (same, 6 words) |

## In play (HUD)

Labels one word each: Clover / Bramble (or u/name, whole: up to 20 characters, shrunk to fit, two lines at
most on the narrowest screens), Now, Next, Best chain (was Best), Combo, Bonks (the BONK! count, as on the result card;
briefly Hits, which read as a good stat),
Sundown x1.5. Combo reads x1.3 (was x1.30) and is the live combo: back to x1 when the 2 s combo
window runs out or after a bonk (it showed the run's best). Sound is a corner icon button (aria-label "Sound",
aria-pressed; was the text "Sound on" in the bottom bar). Twist tag under the clock is the twist name.
First run on a device only: "Tap a column to hop" with a marker over each column, fading out
within 3 s (never blocks taps). A first-run line below takes the place of the text; the column
markers stay until the first hop or the 3 s. Then, in that first run, one line at the moment each thing first
happens, each once, 2 s, one at a time, beside the column in use (never over it, never blocks taps):
the first crate locking on Clover "Locked. Hop away!", a later hop with the next crate following him
"Crates follow you", the first pop "Match 3. Nice!", the first volley's 3 s warning "Pop now to crack acorns!" (was
"Match beside acorns to break them" after they landed), the first bonk "Hop when it locks". Lock and bonk replace a line on screen; the others
wait. In the first run these replace the "Hop!" callouts (later runs keep "Hop!" on the first 3 locks). Wide screens: a panel
right of the planter shows Today / <twist> / <rule> and To beat / <rival> / <score>, and with a mouse
"Arrow keys or click".

| Callout | Before | After |
|---|---|---|
| First lead over a rival who has scored | You lead! | Passed u/name! (or Passed Bramble!), small, the whole name (shrunk to fit), and the tug bar flashes |
| Later lead changes | You lead! / <name> leads | (no callout) Bramble's tag, a bold cream chip, says You lead by 40 / Leads by 165, at most every 3 s; the number is the live margin while the chip shows (it was the margin at the lead change) |
| Acorns cracked by a pop during the warning | Popped 3! / Popped! | Cracked 3 acorns! / Cracked an acorn! |
| Run ends on time, not won | Sundown! | Time's up! (Sundown is the x1.5 bonus word) |
| Last 10 s within 10% of the rival | (none) | Close race! (was Close!, also the near-miss word; once a run; never over Sundown; yellow only when not behind) |
| Near miss (a crate or acorn just missed Clover, bubble at his head) | Close! | Nice dodge! |
| Bramble's wind-up tag | chain x4 / 4 acorns | chain x4 / 4 acorns at you |

Not changed (duel.ts belongs to the characters pass; only the lead line was touched): Go!, Hop!,
Row full!, Combo x1.3 (was x1.30), 2 acorns in, Planter full!, 3 chain!, You win!,
<name> leads, Sundown x1.5, and the chips "<name> winds up" / "Acorns soon". "2 acorns in" and
"<name> winds up" are 3 words.

## Result card (outside the three tiles)

| Item | Before | After |
|---|---|---|
| Title | You took the Golden Carrot! / u/X held on / Planter overflowed | (same), but a won run first reads You beat u/X! (no carrot) until the server confirms the Golden Carrot (then the title and the carrot pop); an unranked win stays You beat u/X! |
| Title, racing your own run (you held it at the start) | You beat u/you! / You took the Golden Carrot! / u/you held on | You beat your own run! until the server confirms, then New record! with the margin line You beat your own run by 197.; a loss reads Your record stands; the rival score label reads Your record (was Their score) |
| Margin, loss (no Golden Carrot) | Lost by 40. | Leads with the first true one of: New best! / Best today! / +120 from last run. / 4 chain! (3 or more) / Lasted all 45s., then Lost by 40. (or Tied.). From this device's past scores (localStorage crate-rain-runs) and the run; none true: unchanged. After an overflow: the brag, then Column 3 filled at 36.2s. (the title says the loss). Wins unchanged. |
| Margin, KO | Column 3 filled up at 36.2s. | Column 3 filled at 36.2s. |
| Took it | Everyone today now races your run. | Everyone now races your run. |
| Won duel, carrot moved | Won your duel, but u/X took it first with 1,234. | Won, but u/X got 1,234 first. |
| Holder | u/X holds the Golden Carrot (1,234) | u/X holds the Golden Carrot: 1,234 |
| Unranked | Unranked run: it does not count for the Golden Carrot. | Unranked run. |
| Practice (after the day's 3 ranked runs) | (none: the button was hidden) | Practice. Not ranked. under the title; the tomorrow block (All 3 runs used today. / countdown) stays; button Practice again; no post button, nothing sent |
| Sending | Sending your run to the garden... | Sending... |
| Conflict | Still recording your run. Tap Retry in a moment. | Still saving. Retry in a moment. |
| Retry button | Couldn't reach the garden. Retry | Not sent. Retry |
| Share button | Share to Garden Gossip / Shared to Garden Gossip | Post to comments / Posted (it posts a comment as you in Garden Gossip) |
| Comment preview (new, under the post button) | (none) | "2,123 on Day 12: took the Golden Carrot. Streak 4. Who's next?" (the exact text, shared/social.ts shareText); taken from a player: "2,123 on Day 12: took the Golden Carrot from sproutqueen by 165. Who's next?" (plain name, no u/, as in the dethrone reply: no mention notification) |
| Streak tile | Day 2 | 2 days (1 day): read as a streak, not the day number |
| Golden Carrot graphic (new) | (none) | a gold carrot over the title when you take it (one pop; still with reduced motion) |
| Rank note under #N | top N% | of 12 players when under 50 players played, and always under #1; top N% only from 50 players and rank 2 down |
| Share refused | Sharing needs permission to comment as you. | Posting needs comment permission. |
| Discuss link | Discuss in Garden Gossip | Garden Gossip |
| Last run, block | That's your 3 runs for today. / Tomorrow: Mole Day in 5:12:33 / You hold the Golden Carrot (1,234). | All 3 runs used today. / Tomorrow: Mole Day in 5:12:33 / You hold the Golden Carrot: 1,234 |
| NEW line under the buttons, every result | (only on the last run, as the countdown) | Tomorrow: Mole Day, or the streak nudge: Streak 2. Play tomorrow to keep it. (was Day 2 of 3 to Sprout: the ranks only name the streak, nothing unlocks) (last run: the nudge only, the countdown stays above) |
| Words, win with runs left (outside tiles) | 27 | 21 (including the new tomorrow line) |
| Words, last run (outside tiles) | 33 | 27 |

## Pause card

| Before | After |
|---|---|
| Paused / The clock is stopped. Auto-pause 1 of 3 this run. / Tap to resume | Paused / Auto-pause 1 of 3. / Resume |
| (third) ... That was the last one. | Last auto-pause this run. |
| Words: 14 | 6 |

## Failure card (WebGL)

| Before | After |
|---|---|
| This game needs WebGL. / Try the Reddit app or another browser. / Your run did not count, but it used one of today's three. / Try again | This game needs WebGL. / Try another browser. (or, when a ranked run was lost: That run used one of today's 3.) / Try again |
| The graphics stopped responding. | The graphics stopped. |
| Words: up to 26 | up to 13 |

## Side board and Scores (was Carrot Log)

Pill "Carrot Log" is "Scores" (it opens today's holders, today's best and, on the result card,
the Hall of Hoppers); its first heading "Carrot Log" is "Today's holders".

| Before | After |
|---|---|
| Nobody has taken the Golden Carrot today. Bramble the fox still holds it. | Bramble the fox still holds it. |
| u/X took it from u/Y with 1,234 | u/X took it from u/Y: 1,234 |
| u/X took it from u/X: 1,234 (holder raised their own record) | u/X raised their record: 1,234 |
| Day 3 · held by Bramble the fox · 1,234 | Day 3 · Bramble the fox · 1,234 |

## Thread comments and posts (src/shared/social.ts, posted by the server)

| Item | Before | After |
|---|---|---|
| Share comment | Clover's Crate Rain Day 12: 2,123 vs 1,980 (+143). Took the Golden Carrot. Goal met. Streak 4, Sprout. | 2,123 on Day 12: took the Golden Carrot. Streak 4. Who's next? (from a player: 2,123 on Day 12: took the Golden Carrot from Alice by 143. Streak 4. Who's next?) |
| Share comment, your own run beaten | 1,327 on Day 2: took the Golden Carrot from clover by 197. Who's next? | 1,327 on Day 2: raised my own record by 197. Who's next? |
| Share, loss | Clover's Crate Rain Day 12: 870 vs 1,412 (-542). The Top Hopper held on. | 870 on Day 12: the Golden Carrot held. Can you take it? |
| Share, comeback | ... Came from behind at Sundown. | ... snatched the Golden Carrot by 12 at Sundown. ... |
| Takeover reply | Alice took the Golden Carrot from Bob, 1,412 to 1,063 (best chain 4). | Alice took the Golden Carrot from Bob with 1,412 on Day 12. Who's next? |
| Takeover reply, holder raised their record | clover took the Golden Carrot from clover with 1,327 on Day 2. Who's next? | clover raised their record to 1,327 on Day 2. Who's next? |
| Milestone reply | Alice just made run number 25 of the day, and the garden is getting busy. Bramble the fox holds the Golden Carrot with 1,063. | Run 25 today, by Alice. Bramble the fox holds the Golden Carrot with 1,063. |
| Sticky prompt | Garden Gossip, day 12. Hit Share after a run and your result lands here. / Today is Acorn Season: Each throw has one more acorn in it. Post your score or what tripped you up. / recap | Garden Gossip, Day 12: Acorn Season. Share your run and reply to others. / recap |
| Recap | Yesterday's Golden Carrot is currently held by Alice with 1,412 after 37 runs. Top: ... | Yesterday: Alice holds the Golden Carrot with 1,412 after 37 runs. Top: ... |
| Finale | That's day 12. Alice kept the Golden Carrot with 1,412 after 37 runs. Top: ... Today's garden is already open. | Day 12 is done: Alice kept the Golden Carrot with 1,412 after 37 runs. Top: ... |
| Post title | Clover's Crate Rain, Day 12: Acorn Season | (same) |
| Words: share 18, takeover 13, milestone 25, sticky 35 | share 11, takeover 14, milestone 13, sticky 12 |

## Not covered

- garden/markup.ts card-start / card-result / card-pause: sliced off by gardenview.ts, never shown.
- The flat (2D) view's own HUD strings (src/client/flat/hud.ts) were not inventoried.
