# R5: AI-tell audit, Throne of Chains (Claude, skeptical judge)

Scope: screenshots font-start-390, font-mid-390, font-result-390, font-splash-400, font-mid-1280; README.md, docs/DEVPOST.md, src/client/game.html, src/client/splash.html, src/shared/twists.ts, src/shared/social.ts, strings in src/client/game.ts and src/client/scenes/Play.ts, src/client/textures.ts. Read-only review; line numbers are from the snapshot taken 2026-12-07 while another agent was editing src.

## 1. Scores (10 = obviously AI-made)

| Area | Score | One-line reason |
|---|---|---|
| Visual art | 7/10 | Shield, sword, crown and gem on glossy rounded-square tiles with a highlight band across the top: the default "fantasy match-3" icon set. Parchment, Cinzel and a red pill CTA complete the template. |
| UI layout | 6/10 | Centered card, a row of four icons, title, italic subtitle, dashed callout, tan stat block, diamond bullets, full-width red button. Every block is symmetric and equally weighted. The in-game HUD is better. |
| In-game copy | 6/10 | Correct and readable, but nobody is speaking. "The standard assault." "Falls can chain!" "Practice away." The specific lines (column + timestamp) are good. |
| Social/comment text | 6/10 | Emoji-prefixed bold header, em dashes, and an engagement prompt ("How are you handling it? Post your best chain or a tip.") that reads like a community-manager bot. |
| README/Devpost prose | 7/10 | Even sentence rhythm, bold-label bullets, aphorisms in "What we learned", a "not only X" construction, and the tagline pasted twice into README line 3. The private checklist is honest; the public text is tidy and voiceless. |

Overall: a judge who has seen 50 AI entries will file this under "competent, probably AI-assisted" within 5 seconds of the start card. The mechanic (ghost boulders) is original. The packaging is not.

## 2. Concrete tells

### Visual art
- **Canonical icon set.** `textures.ts:28-33` and `game.html:15-51`: shield, sword, crown, gem. These four are the most common "medieval" glyphs an image model or an LLM picks. A gem is not even heraldic; it comes from match-3 genre memory.
- **Gloss band on every tile.** `game.html:18,25,36,48` (`path d="M10 44V24A16 16..." opacity=".55"`) and `textures.ts:150-153` (linear gradient light→base). This is the glossy "candy tile" look. Screenshot font-mid-390 bottom four rows: 24 tiles, all identical bevels, perfectly aligned. Nothing looks enamelled or stone, despite the comment at `textures.ts:145` ("Enamelled stone tile").
- **Perfect geometry.** Shield is mirror-symmetric (`textures.ts:68-81`), crown points are at exact 18px steps (`:104`), sword is a rotate(45). No wobble, no hand. Only the boulder (`:159-187`) and the crack (`:234-256`) have irregularity, and they are the best-looking art in the game.
- **Parchment + Cinzel.** `PALETTE.parchment 0xefe0bd` (`textures.ts:15`), Cinzel display + Alegreya body (`Play.ts:27-28`). Cinzel small-caps on a cream card is the most common "fantasy" pairing in generated UIs. Screenshots: every header ("THRONE OF CHAINS", "HOUSE CHAMPION", "KNOCKED OUT", "SIEGE THE THRONE").
- **Gradient/drop-shadow CTA.** Red button with darker bottom lip, full card width (font-start-390 y~1070-1175, font-result-390 y~880-985, font-splash-400 center). Same button on three screens.
- **Splash composition.** font-splash-400: centered crest row, centered title, centered subline, centered red-text line, centered button, radial vignette. Template hero. The crenellation strip at the top is the one authored-feeling element. (The boulder-volley SVG in `splash.html:61-66` did not render visibly in this screenshot, or is too faint to see. Check it.)
- **Empty courtyard.** font-mid-1280 and font-mid-390: the top 60% of the board is flat dark rectangles with a faint grid. The castle has no named place, no banners, no damage state until the end.

### UI layout
- **Start card stack** (font-start-390): 4 icons → title → italic sub → dashed box → tan box → 3 diamond bullets → red button → links → credit. Seven stacked blocks, all centered, and none of them leads.
- **Redundant champion block.** font-start-390 y~700-825 reads "CHAMPION / HOUSE CHAMPION / 816 PTS". The label repeats the name.
- **Symmetric stat pair.** font-result-390 y~740-855: "BEST CHAIN 0 | BOULDERS SMASHED 0", two equal tan cells. A dashboard pattern.
- **Over-explained result card.** font-result-390 repeats the full 3-bullet "How to play" (`game.html:157-164`) under a loss. Showing rules again after a game over is the UI explaining itself.
- **Tip ribbon over the board.** font-mid-390 y~395-440 shows "POP CRESTS TO SMASH INCOMING BOULDERS!" (`Play.ts:519`) in all caps with an exclamation mark, layered over the INCOMING band. It reads like a tutorial toast.
- **Mixed-case inconsistency.** font-result-390 shows "House Champion" in title case next to small-caps "YOUR SCORE". It looks assembled, not designed.
- **Bug that also reads as generated.** font-result-390: score 0 vs 816 shows "817 pts short of House Champion" (should be 816 short, or "817 to win"). Copy that is slightly off reads as machine-written.

### In-game copy
- `twists.ts:6` `'The standard assault.'` A placeholder with no meaning.
- `game.html:65` `"Chain-pop crests to out-siege today's champion"`. A coined verb compound ("chain-pop", "out-siege") that crams the genre into one line.
- `game.html:90,161` `"Join 3 or more touching crests of a kind to pop them. Falls can chain!"`. "Falls can chain!" is the cheerful-tutorial register.
- `game.html:91,162` `"You have 45 seconds to out-score the champion. Your pops smash their boulders."`. Two even clauses. "Your pops" is awkward.
- `game.ts:591` `'Still offline. Practice away, or retry in a moment.'` The breezy "X away" is a stock assistant phrase.
- `game.html:175` / `game.ts:526` `'The clock is stopped.'`. Fine, but flat.
- `game.ts:476` `'Sending your siege to the throne…'` and `game.ts:436` `'Could not reach the throne. Try again.'`: every message gets a theme noun swapped in. Consistent theming with no variance is an LLM signature.
- Em dashes in UI strings: `game.ts:37` `'No sieges left today — come back tomorrow'`, `game.ts:490` `'Still recording your siege — tap Retry in a moment.'`, `game.ts:526` `' — the last one'`, `game.html:144` `"Couldn't reach the castle — Retry"`. Players will not type an em dash; judges notice them.
- `Play.ts:1041` `'WALLS BREACHED'`, `Play.ts:1047` `'TIME!'`, `Play.ts:903` `` `${step} CHAIN!` ``. These are genre-standard and acceptable. The genre expects them.

### Names
- **"Throne of Chains"**: an "X of Y" fantasy title one word off *Game of Thrones* / *Throne of Glass*. It is the first name an LLM proposes.
- **"House Champion"** (`api.ts:27`): a role, not a name. It shows up 4 times on two screens.
- **"Siege Log"**: OK, but paired with "Throne Log" (`game.ts:83`) it reads like a naming system rather than names.
- **Twists** (`twists.ts:6-10`): "Calm Banners" (banners have nothing to do with fewer crests; it sounds generated), "Deep Start" (an engineering term), "Rush" (generic), "Classic Siege" (a placeholder). "Heavy Boulders" is fine.
- **Goals** (`goal.ts:11-15`): "Never let a column reach the danger zone" uses "danger zone", a stock phrase.

### Social/comment text (`social.ts`)
- `:140,142` `'⚔️ **Siege Log** — reply here with your daily result (use the Share button after a siege).'`: emoji + bold header + em dash + parenthetical. Bot formatting.
- `:147` `` `Today's twist: ${name} — ${blurb}. How are you handling it? Post your best chain or a tip.` ``: the engagement-question-plus-CTA pair is the most recognizable AI community-post move.
- `:84` share line `🏰 Day N · X pts · best chain N · ...`: the middot chain is fine for a share card. The castle emoji is the generic pick.
- `:77` `'walls breached at 36s vs ... — rematch tomorrow'`, `:94` `'Throne taken: A dethroned B — 1,200 vs 900 (best chain 4)'`, `:115,119` recap/finale with em dashes. Every template has an em dash.
- `:126-127` title `'Throne of Chains — Day N: Twist · defend or dethrone X'`: "defend or dethrone" is an alliterative pair, a tidy LLM flourish.

### README / Devpost prose
- **Tagline pasted into the body.** README `:3` starts "The champion's ghost hurls boulders at you, and your run becomes the next challenger's boss." It then ends with "...and your run becomes the next challenger's ghost." The same idea appears twice in one paragraph, a sign it was spliced.
- **Aphorisms.** DEVPOST `:68` "Showing the opponent's play beats showing their score." `:70` "New players need a quiet start." These are tidy lessons-learned lines.
- **"Not only X" construction.** DEVPOST `:61` "The ghost duel works as a feature and not only a score comparison." DEVPOST `:39` "To make it feel like a duel and not a leaderboard".
- **Bold-label bullet lists everywhere.** DEVPOST `:43-49`, `:53-57`; README `:21-39`. Every bullet uses the same "**Label.** Sentence." shape.
- **Uniform rhythm.** DEVPOST `:20`: six sentences of 8-14 words, all declarative. The paragraph has no fragment, no aside and no joke.
- **Redundancy.** DEVPOST `:55` "...under a ceiling the rules imply. This is validated server-side; a full input replay is next." The paragraph already said the server validates it.
- **"Around that loop:"** (DEVPOST `:24`): consultant transition.
- **Inspiration** (DEVPOST `:37-39`): the best paragraph in the doc ("the half second when you could see a chain about to happen"). It is still generic: "classic mobile chain-combo match puzzles" is vague on purpose (rightly, for IP reasons), but it names no year, place or person.
- Triads: README `:3` "tap columns..., line up..., and let the falling pieces..." and DEVPOST `:62` "a Siege Log, flair and streaks". These are mild.

## 3. What already feels authored (keep these)

- `game.ts:185` "Column 3 reached the top at 35.0s". Specific, forensic, good.
- `social.ts:77` "walls breached at 36s" and `:79` "beat X but the throne had moved on". These have actual voice.
- `twists.ts:10` "The courtyard starts four rows deep." Grounded in the place.
- `game.ts:526` "Auto-pause 2 of 3 this run". An honest, odd, specific rule.
- `game.ts:221` "You won your duel, but X took the throne first with N." A real situation, stated plainly.
- Boulder art (`textures.ts:159-187`, irregular radii + crack strokes) and the wall crack texture (`:234-256`). Use these as the art direction for everything else.
- Splash crenellation strip (font-splash-400 top) and the dashed boulder trajectory in `splash.html:61-66`.
- DEVPOST `:32` "in simulation a casual player (about 1.2 s per move) beats it about 57% of the time". A real number with its caveat. Also `:88` (private).
- DEVPOST `:37` "the half second when you could see a chain about to happen". Keep it and make it more personal.
- README `:41` "Day #1 was 2026-12-07." Plain and dated.
- In-game HUD (font-mid-1280): tug-of-war bar with a boulder as the marker, and the INCOMING band with boulder icons. This is the game's real identity and is not template.

## 4. Top 10 cheapest fixes, ranked by impact

1. **Kill the gloss and redraw the four crests as heraldic charges with a hand.** Delete the highlight path (`game.html:18,25,36,48`, `splash.html:14,21,32,44`) and the light→base gradient (`textures.ts:150-153`); fill flat `c.base`. Replace the charges: blue = **tower** (three merlons), red = **boar's head** or **axe**, gold = **three keys** or a **sun**, green = **oak leaf** (drop the gem). Draw each silhouette with a seeded ±2-3 px vertex jitter, the same trick `drawStone` already uses, so edges look inked. Give tiles slightly uneven corner radii (18/21/19/22) and a 1-2° random rotation per tile instance in Play.ts. This is the single biggest "not a template" signal.

2. **Name the castle and the house ghost.** `HOUSE_NAME = 'House Champion'` → `'Old Garran'` (or any short, slightly odd name). Name the keep, e.g. **Hollowmere**. Start card champion block: `"On the throne of Hollowmere: Old Garran, 816"`. Result: `"Old Garran 816"`. Social: `displayName` House → `'Old Garran'`. One constant, 10+ screens fixed.

3. **Rewrite the start-card subline and the Classic blurb.**
   - `game.html:65` → `Someone's sitting on the throne. You have 45 seconds to knock them off.`
   - `twists.ts:6` → `blurb: 'No tricks today. Just the wall and whoever is on top of it.'`
   - `twists.ts:7-10` names: `Rush` → `Sappers` ("Sappers raise the wall every 6 seconds."), `Calm Banners` → `Three Banners` ("Only three crests on the field. Chains come easier."), `Deep Start` → `Rubble Morning` ("The courtyard starts four rows deep."), keep `Heavy Boulders` or use `Trebuchet Day`.

4. **De-bot the Siege Log comment** (`social.ts:140-147`). Drop the emoji, bold header, em dash and engagement question:
   - evergreen: `Siege Log. Hit Share after a run and your result lands here.`
   - daily: `` `Siege Log, day ${n}. Today is ${twist.name}: ${blurb}. Post your result below. If you figured out how to keep the right column down, tell people.` ``

5. **Strip every em dash from user-facing strings** (14 in the audited files). Exact replacements:
   - `game.ts:37` → `'No sieges left today. Come back tomorrow.'`
   - `game.ts:490` → `'Still recording your siege. Tap Retry in a moment.'`
   - `game.ts:526` suffix → `'. That was the last one.'`
   - `game.html:144` → `Couldn't reach the castle. Retry`
   - `social.ts:77` → `` `walls breached at ${s}s against ${opp}. Rematch tomorrow` ``
   - `social.ts:94` → `` `${user} took the throne from ${prev}, ${score} to ${prevScore} (best chain ${n}).` ``
   - `social.ts:115` → `` `Yesterday ${champ} held the throne with ${score} after ${sieges}.` ``
   - `social.ts:126` → `` `Throne of Chains, Day ${n}: ${twistName}` `` and drop "defend or dethrone" → `` ` (${champion} is on the throne)` ``.

6. **Put a real author line on the start card.** Replace `"by u/Equivalent_Paint5450 / A new siege every day at 00:00 UTC"` (`game.ts:258`) with a first-person line the author actually means, e.g. `made by u/Equivalent_Paint5450. I lose to Old Garran about half the time.` The author must check that the claim is true for them. One sentence of voice outweighs every polished paragraph.

7. **Fix README line 3 and the Devpost aphorisms.**
   - README `:3` → `A daily chain puzzle inside a Reddit post. Whoever holds the throne is a ghost you play against: every chain they made comes at you as boulders. Beat their score in 45 seconds and your run becomes the ghost the next person fights.` Delete the second "next challenger's" clause.
   - DEVPOST `:68-70` → `Early builds showed the champion's score as a number and nobody cared. Once their chains arrived as boulders, playtesters started yelling at the ghost.` (Only if true; otherwise state the real observation.) `The 8-second grace period changed first-game losses more than any scoring tweak.`
   - DEVPOST `:61` → `You can watch the champion's chains land on your board and fight them off.`
   - Delete DEVPOST `:55` second-to-last sentence "This is validated server-side;".

8. **Cut the result card down.** Remove the "How to play" details on the result card (`game.html:157-164`). Merge the stat pair into one line: `Best chain 0 · 0 boulders smashed`. Fix the "817 pts short" string so it says `816 behind Old Garran` (or `817 to take the throne`). Make the knockout sub voiced: `Column 3 hit the battlements at 35.0s.`

9. **Break the start-card symmetry.** Remove the dashed callout box and the tan champion box. Lay out: title left-aligned, then one line `Day 1 · Classic Siege · no tricks today`, then the champion as a large name with a wax-seal crest beside it (reuse the crown/tower charge rotated 8°, with an uneven outline). Collapse the three diamond bullets into one line, `Tap a column. Match 3. Your pops smash their boulders.`, and move the rest behind a "?" icon.

10. **Give the empty courtyard a place.** Behind the board, draw 2-3 tattered banners in the champion's crest colour hanging from the battlements (`textures.ts`, slight sine sway), plus a faint painted "HOLLOWMERE" carved into the bottom lintel. Lower the tip ribbon (`Play.ts:519`) to sentence case without the exclamation: `Pop crests to smash their boulders`.

## Open questions
- The splash boulder-volley SVG (`splash.html:61-66`) is not visible in font-splash-400. It may have been removed by CSS or be off-canvas. If it renders, it is the best authored element on the splash; make it bigger.
- Whether "Throne of Chains" can still be renamed (listing slug is `throne-of-chains`). If not, the named castle (fix 2) carries the identity instead.
