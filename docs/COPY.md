# Player-visible copy: inventory, before and after

Rules applied: one idea per string; start sheet at most 4 text items above the button; HUD labels
one word; callouts at most 2 words; how-to is 3 short lines led by crate icons; pause and failure
cards one sentence plus one button; twist blurbs at most 6 words; thread comments one line each; no
sentence explains what an icon or number already shows. Kept on purpose (needed once a day): runs
left, who holds the Golden Carrot and their score, today's twist. The result tiles (best chain,
rank, streak) belong to the characters pass and are not listed here.

Word counts are per screen, counting every visible string (names and numbers count as one word).

## Feed card (splash.html / splash.ts)

| Item | Before | After |
|---|---|---|
| Headline, before data | Someone holds the Golden Carrot. Beat their score in 45 seconds. | Take the Golden Carrot in 45 seconds. |
| Headline, live | u/X holds the Golden Carrot with 850. Beat it in 45 seconds. | u/X holds the Golden Carrot: 850 |
| Twist line | Day 3: Mole Day | (same) |
| Button, out of runs | See today's Golden Carrot | See the Golden Carrot |
| Words on card (live) | 20 | 14 |

## Start sheet (game.html, game.ts showStartInfo / applyToday)

| Item | Before | After |
|---|---|---|
| Day chip | Day 3: Sunny Day | (same) |
| Title | Clover's Crate Rain | (same) |
| Holder line, fox | Beat Bramble the fox's 850 in 45 seconds | Bramble holds the Golden Carrot: 850 / Be the first to take it. |
| Holder line, player | Beat u/X's 850 in 45 seconds | [Snoovatar or initial] u/X holds the Golden Carrot: 850 |
| Button | Start hopping (3 left) | (same: runs left) |
| Streak | Your streak Day 2 (best 4) | Streak 2 (best 4) |
| Runs today | 12 runs today | (same) |
| Logged out | Unranked Sign in to compete | Unranked Sign in |
| Offline | Offline practice, not ranked Retry | Offline practice Retry |
| Retry button | Retry connection / Connecting... | Retry / Connecting... |
| Still offline | Still offline. You can keep practicing and try again in a bit. | Still offline. |
| Out of runs | No runs left today. Come back tomorrow. | No runs left. Back tomorrow. |
| New day | A new day started. Here's today's board. | New day, new garden. |
| Credit | by u/X · launched Dec 8, 2026 | by u/X |
| Words, closed sheet (player rival) | 30 | 24 |

Text items above the button: day chip, title, holder line (plus the message line only when
there is one): 3 to 4.

### How to play pane (start sheet and result card)

| Before (start sheet) | After (both cards) |
|---|---|
| Tap a column to hop. You have 45 seconds. | [blue crate] Tap a column to hop. |
| The next crate follows you, locks onto your column and drops: hop away. | [orange crate] The crate follows you, then drops. |
| Match 3 touching crates to pop them. Falls can chain. | [three clover crates] Match 3 to pop. Pops chain. |
| The rival's chains become acorns. Your pops crack them. (r3: ...1, then 2, then 3 as your chain grows.) | (removed: the fox tag and callouts say it in play) |
| Sundown, the last 10 seconds: every pop scores x1.5. | (removed: the Sundown banner says it in play) |
| Same garden for everyone. You race their real hops. | (removed) |
| Bugs? Post them in Garden Gossip. | Bugs? Post in Garden Gossip. |
| Words: 69 (start), 63 (result) | 20 (start), 15 (result) |

### Today pane

| Before | After |
|---|---|
| Mole Day: A mole pushes the soil up every 6 seconds. | Mole Day: The soil rises every 6 seconds. |
| Today's goal: Make a 3 chain | Goal: Make a 3 chain |
| u/X took the Golden Carrot from u/Y. | u/X took it from u/Y. |
| Yesterday: u/X held the Golden Carrot with 1,234 | Yesterday: u/X, 1,234 |
| Words: 33 | 20 |

## Twists (src/shared/twists.ts, garden/markup.ts GARDEN_TWISTS; ids unchanged)

| Id | Before | After |
|---|---|---|
| classic | Sunny Day: Plain rules, no extras. The cleanest scores. | Sunny Day: Plain rules. Cleanest scores. |
| rush | Mole Day: A mole pushes the soil up every 6 seconds. | Mole Day: The soil rises every 6 seconds. |
| calm | Three Veg Day: Only three kinds of veg, so matches come easier. | Three Kinds Day: Three crate kinds: easier matches. |
| heavy | Acorn Season: Each throw has one more acorn in it. | Acorn Season: One more acorn per throw. |
| deepStart | Messy Shed: The planter starts four rows full. | (same, 6 words) |

## In play (HUD)

Labels already one word each: Clover / Bramble (or u/name), Now, Next, Best, Combo, Bonks,
Sundown x1.5, Sound on. Twist tag under the clock is the twist name.

| Callout | Before | After |
|---|---|---|
| First lead over a rival who has scored | You lead! | Passed u/name! (or Passed Bramble!) and the tug bar flashes |
| Later leads | You lead! | (same) |
| Last 10 s within 10% of the rival | (none) | Close! (once a run) |

Not changed (duel.ts belongs to the characters pass; only the lead line was touched): Go!, Hop!,
Row full!, Combo x1.30, Popped 3!, 2 acorns in, Planter full!, 3 chain!, You win!, Sundown!,
<name> leads, Sundown x1.5, and the chips "<name> winds up" / "Acorns soon". "2 acorns in" and
"<name> winds up" are 3 words.

## Result card (outside the three tiles)

| Item | Before | After |
|---|---|---|
| Title | You took the Golden Carrot! / u/X held on / Planter overflowed | (same) |
| Margin, KO | Column 3 filled up at 36.2s. | Column 3 filled at 36.2s. |
| Took it | Everyone today now races your run. | Everyone now races your run. |
| Won duel, carrot moved | Won your duel, but u/X took it first with 1,234. | Won, but u/X got 1,234 first. |
| Holder | u/X holds the Golden Carrot (1,234) | u/X holds the Golden Carrot: 1,234 |
| Unranked | Unranked run: it does not count for the Golden Carrot. | Unranked run. |
| Sending | Sending your run to the garden... | Sending... |
| Conflict | Still recording your run. Tap Retry in a moment. | Still saving. Retry in a moment. |
| Retry button | Couldn't reach the garden. Retry | Not sent. Retry |
| Share button | Share to Garden Gossip / Shared to Garden Gossip | Share to Gossip / Shared |
| Share refused | Sharing needs permission to comment as you. | Sharing needs comment permission. |
| Discuss link | Discuss in Garden Gossip | Garden Gossip |
| Last run, block | That's your 3 runs for today. / Tomorrow: Mole Day in 5:12:33 / You hold the Golden Carrot (1,234). | All 3 runs used today. / Tomorrow: Mole Day in 5:12:33 / You hold the Golden Carrot: 1,234 |
| NEW line under the buttons, every result | (only on the last run, as the countdown) | Tomorrow: Mole Day, or the streak nudge: Day 2 of 3 to Sprout / Come back tomorrow to keep your streak (last run: the nudge only, the countdown stays above) |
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

## Side board and Carrot Log

| Before | After |
|---|---|
| Nobody has taken the Golden Carrot today. Bramble the fox still holds it. | Bramble the fox still holds it. |
| u/X took it from u/Y with 1,234 | u/X took it from u/Y: 1,234 |
| Day 3 · held by Bramble the fox · 1,234 | Day 3 · Bramble the fox · 1,234 |

## Thread comments and posts (src/shared/social.ts, posted by the server)

| Item | Before | After |
|---|---|---|
| Share comment | Clover's Crate Rain Day 12: 2,123 vs 1,980 (+143). Took the Golden Carrot. Goal met. Streak 4, Sprout. | 2,123 on Day 12: took the Golden Carrot. Streak 4. Who's next? |
| Share, loss | Clover's Crate Rain Day 12: 870 vs 1,412 (-542). The Top Hopper held on. | 870 on Day 12: the Golden Carrot held. Can you take it? |
| Share, comeback | ... Came from behind at Sundown. | ... snatched the Golden Carrot by 12 at Sundown. ... |
| Takeover reply | Alice took the Golden Carrot from Bob, 1,412 to 1,063 (best chain 4). | Alice took the Golden Carrot from Bob with 1,412 on Day 12. Who's next? |
| Milestone reply | Alice just made run number 25 of the day, and the garden is getting busy. Bramble the fox holds the Golden Carrot with 1,063. | Run 25 today, by Alice. Bramble the fox holds the Golden Carrot with 1,063. |
| Sticky prompt | Garden Gossip, day 12. Hit Share after a run and your result lands here. / Today is Acorn Season: Each throw has one more acorn in it. Post your score or what tripped you up. / recap | Garden Gossip, Day 12: Acorn Season. Share your run and reply to others. / recap |
| Recap | Yesterday's Golden Carrot is currently held by Alice with 1,412 after 37 runs. Top: ... | Yesterday: Alice holds the Golden Carrot with 1,412 after 37 runs. Top: ... |
| Finale | That's day 12. Alice kept the Golden Carrot with 1,412 after 37 runs. Top: ... Today's garden is already open. | Day 12 is done: Alice kept the Golden Carrot with 1,412 after 37 runs. Top: ... |
| Post title | Clover's Crate Rain, Day 12: Acorn Season | (same) |
| Words: share 18, takeover 13, milestone 25, sticky 35 | share 11, takeover 14, milestone 13, sticky 12 |

## Not covered

- garden/markup.ts card-start / card-result / card-pause: sliced off by gardenview.ts, never shown.
- The flat (2D) view's own HUD strings (src/client/flat/hud.ts) were not inventoried.
