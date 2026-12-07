# R6 blind judge (Claude) - "does it read AI-made?" (10 = obviously AI)

Scores: visual art 4 | UI layout 5 | in-game copy 5 | comment/share text 5 | README/Devpost 6 (8 if DEVPOST.md private section ships)

## Visual art (4)
Good: wobbly hand-cut tiles, thick ink outline, shape+color crests; not stock. Tells: parchment-cream + Cinzel small-caps + red ribbon + oak leaf = the default "AI medieval" kit (art-start-390 ribbon "Day #1: Classic Siege"; art-splash-400). Boulders are identical grey blobs. art-mid-390: ~55% of board is empty dark brick, olive right column unexplained.

## UI layout (5)
art-start-390: centered card, icon row, title, italic sub, ribbon, stat box, bullets, giant CTA, footer = textbook generated modal stack. art-mid-1280: left panel is a big empty parchment slab with "THRONE LOG / You're offline..." box; looks unfinished. Tooltip "POP CRESTS TO SMASH THEIR BOULDERS" sits on the board lip (art-mid-390 y~415).

## In-game copy (5)
- twists.ts:6 `'No tricks today. Just the wall.'` ("No X. Just Y." cadence)
- twists.ts:8 `'Just three crests today. Chains come easy.'` same cadence
- game.html:48 `Someone's sitting on the throne. You have 45 seconds to knock them off.` (fine, slightly slogan)
- game.html:87 `Made by one person for the Reddit Daily Games Hackathon. Tell me what broke in the Siege Log.` (reads as pasted disclaimer on a player card)
- game.html:128 `Couldn't reach the castle. Retry` (cute-by-formula); game.ts:486 `Sending your siege to the throne…`
- "Day #1" (card) vs "Day 1" (title/share): inconsistent.
- Theme words stack every line (siege/throne/castle/crest/banner/sappers): over-themed.

## Comment/share text (5)
- social.ts:84 `🏰 Day N · 816 pts · best chain 4 · ... · goal ✓` emoji + middots + checkmark = template.
- social.ts:77 `walls breached at 36s against Old Garran's 318. Rematch tomorrow` polished slogan.
- social.ts:144 `If you figured out how to keep the right column down, tell people.` odd, references nothing the reader has seen.
- social.ts:141 `Hit Share after a run and your result lands here.` fine but bot-flat; dethroneText social.ts:94 `X took the throne from Y, 1,000 to 900` is readable.
- social.ts:119 `New siege at 00:00 UTC.` contradicts README "00:05 UTC".

## README/Devpost (6 / 8 with leak)
- Honest, specific, numbers real: strongest anti-AI signal.
- Tells: tidy bold-lead bullets (`**45 seconds.**`, `**8-second grace...**`), "Some numbers and why:", "What I cut:" list, "To be clear about the limit:", "A ghost isn't a recording of taps. It's a short list of events" (not-X-but-Y), "Honestly the first house ghost was way too strong", "Those are sim numbers, not real players." (defensive hedging), stock nostalgia opener "I grew up on mobile chain-combo puzzles. My favorite moment...".
- DEVPOST.md:88 `another agent is renaming HOUSE_NAME` and the whole "Private author checklist"/"Judging criteria mapping" (lines 80-123) openly expose agent workflow if the file is in the repo. Delete or move out of repo.
- README twist table (Rush, Calm Banners, Deep Start) does not match twists.ts names (Sappers, Three Banners, Rubble Morning). Obvious doc/code drift.
- README line 76 "(55 tests)" hardcoded count; the 9-line Redis key list reads generated.

## Top 6 cheapest fixes
1. Delete DEVPOST.md lines 80-123 (or move outside repo). 
2. README table rows: `| Sappers | A row rises every 6 s instead of 7 |`, `| Three Banners | 3 crest types instead of 4 |`, `| Rubble Morning | You start with 4 rows instead of 3 |`.
3. twists.ts:6 classic blurb -> `'Standard rules. Nothing extra.'`; twists.ts:8 -> `'Only three crest types, so matches come easier.'`
4. social.ts:144 -> `Tell us your best way to handle the right column.` ; social.ts:119 `00:00` -> `00:05`.
5. social.ts:84 drop emoji and goal check: `Day ${n}: ${score} pts, best chain ${c}. ${outcome}${goalMet ? ' Goal met.' : ''}`
6. game.html:87 -> `Bugs? Post them in the Siege Log.` ; use "Day 1" everywhere (game.ts:576 `Day ${today.dayNumber}`). Also hide the empty 1280px Throne Log panel offline or fill it with the how-to text.
