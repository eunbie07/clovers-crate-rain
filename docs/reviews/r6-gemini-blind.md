# Blind Judge Review: Throne of Chains

**Verdict:** Clearly AI-assisted, heavily de-slopped. Visually it beats most AI entries by avoiding neon gradients and emoji spam, but procedural stamping, an empty desktop pane, over-scrubbed "not X, Y" prose, cross-file drift, and literal agent leaks in `docs/DEVPOST.md` give it away.

## AI-Made Scores (1–10; 10 = obviously AI)

- **Visual art:** 4/10 — Restrained woodcut palette works well, but procedural stamping shows on inspection.
- **UI layout:** 5/10 — Clean splash (`art-splash-400.png`), awkward desktop dead space and formulaic start card.
- **In-game copy:** 5/10 — Mostly tight, tripped up by LLM cadence and a defensive solo-dev note.
- **Comment/share text:** 5/10 — Compact shares, marred by a fake-specific daily prompt.
- **README/Devpost prose:** 8/10 — Over-scrubbed terse AI voice plus literal agent leaks in the file.

## Concrete Tells

- **Literal AI-agent leaks (`docs/DEVPOST.md:88, 103`):** `"another agent is renaming HOUSE_NAME in src/shared/api.ts"` and `"the user deletes them"`. Instant giveaway.
- **Repeated "X, not Y" cadence:** Six uses across two short docs (`README.md:47, 51`; `docs/DEVPOST.md:47, 52, 60, 107`), e.g. `"Rows rise on a clock, not on moves."`, `"Those are sim numbers, not real players."` Also sanitized nostalgia (`docs/DEVPOST.md:37`: `"I grew up on mobile chain-combo puzzles."`).
- **Multi-pass doc drift:** `README.md:29-32` lists `Rush`, `Calm Banners`, `Deep Start` vs `src/shared/twists.ts:7-10` (`Sappers`, `Three Banners`, `Rubble Morning`). `src/client/game.html:87` says `"Reddit Daily Games Hackathon"` vs `README.md:5` `"Reddit's Game of the Day Hackathon"`. `src/shared/social.ts:119` says `"00:00 UTC"` vs `README.md:22` `"00:05 UTC"`.
- **Over-compensating human voice (`src/client/game.html:87`, `art-start-390.png` bottom):** `"Made by one person for the Reddit Daily Games Hackathon."` A defensive solo-dev claim on the start modal triggers skepticism.
- **LLM cliché & forced flavor:** `src/shared/twists.ts:6` (`"No tricks today. Just the wall."`) and `src/client/game.html:128` (`"Couldn't reach the castle. Retry"`).
- **Fake-specific bot prompt & logic slip (`src/shared/social.ts:144, 77`):** Every daily thread asks `"If you figured out how to keep the right column down, tell people."` on a symmetric board. Loss text says `"Rematch tomorrow"` despite 3 daily sieges.
- **Procedural art & layout tells:**
  - `art-mid-390.png` / `art-mid-1280.png`: every same-color crest repeats the exact jittered silhouette; incoming bar and `art-splash-400.png` top-right stamp the identical `>`-cracked boulder.
  - `art-mid-1280.png` left panel: ~65% blank parchment below `THRONE LOG`; `NEXT` bar shows two empty vertical dividers.
  - `art-mid-390.png` top of board: `POP CRESTS TO SMASH THEIR BOULDERS` bar overlaps the white battlements.

## Top 6 Cheapest Remaining Fixes

1. **`docs/DEVPOST.md:80-123` (remove agent leaks):** Replace lines 80–123 with `` (delete the private checklist from the committed file).
2. **`src/client/game.html:87` (fix hackathon name + tone):**
   `<p class="author">Built for Reddit's Game of the Day Hackathon. Bug reports welcome in the Siege Log.</p>`
3. **`src/shared/social.ts:144` (replace "right column" prompt):**
   `` `Today is ${extra.twist.name}: ${extra.twist.blurb} Post your score or what tripped you up.` ``
4. **`README.md:28-32` (sync twist table with `twists.ts`):**
   `| Classic Siege | Standard rules |`, `| Sappers | A row rises every 6 s instead of 7 |`, `| Three Banners | 3 crest types instead of 4 |`, `| Heavy Boulders | Each volley has one extra boulder |`, `| Rubble Morning | You start with 4 rows instead of 3 |`
5. **`src/shared/twists.ts:6` (cut "No X. Just Y." cliché):**
   `classic: { name: 'Classic Siege', blurb: 'Standard rules: 4 crests, 7-second rise.' },`
6. **`src/shared/social.ts:77` (fix misleading loss text):**
   `` if (o.result === 'lost') return `walls breached at ${Math.round(o.endT / 1000)}s against ${opp}`; ``
