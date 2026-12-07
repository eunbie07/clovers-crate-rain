# R4 — Strategy review: what else decides winning (Critic, 2026-12-07)

Excluded (already known): on-device verification, <1 min video, seeding demo activity, feedback survey.

## Verdict: ITERATE
The engineering is ahead of the presentation. The core idea ("your run becomes the next player's boss") is genuinely
differentiated, but nothing a judge sees in the first 5 seconds (feed card, Devpost title/thumbnail, first paragraph)
says so. Daily content is parameter-only and repeats inside the judging week.

## (a) Prize categories
- Only two project prizes are reachable: Best Daily Game ($15k, 1) and Honorable Mention ($1k x10). Best Ported is
  ineligible (new IP; overview.txt "must own the original app/IP"). One prize per project (official-rules l.209).
- Realistic position today: Honorable Mention band. Prior Best Daily Game (BridgeDit) won on UGC + high polish;
  honorable mentions were mostly pure puzzles (R1_SYNTHESIS.md #15). We are a pure puzzle with a UGC-shaped hook
  that is not yet framed as UGC on any judge-facing surface.
- Tie-breaker order is UX > Polish > Reddit-y > Daily (rules l.177). UX is the first tiebreaker; polish items from
  r3-claude-player.md (desktop 1280x720 strip, harsh 0-score result card) cost more than any new feature adds.
- To raise toward Best Daily Game: make "community-made boss" legible (feed card + title), add one daily-unique
  objective, fix desktop layout (judges on desktop are likely).

## (b) Differentiation / 5-second legibility / screenshot moment
- Feed card (docs/submission/05-feed-card.png): logo + "Beat today's champion in 45 seconds" + Day/twist + button.
  No board, no champion name or score, no boulders. It reads as a generic match-3 title card. The `splashHeadline`
  ("Beat Alice's 1,412 in 45 seconds") exists in src/shared/social.ts but the captured card shows the House variant;
  for judges it will usually say House unless real humans play.
- The duel (boulders flying from the crown, your pop smashing them) is the screenshot moment, and the only current
  capture of it (play-incoming.png) shows score 0 vs 298, a tip covering the danger line, and 0.8 s left. It reads as
  "losing", not "fighting back".
- Competitor field: 4,346 participants; match-3/drop puzzles and score-attack dailies will be common ("clone apps of
  popular games" is a listed negative). Async ghost racing already placed before (Delta-V, R1 #13). Our distinct bit
  is the attack/parry loop + throne succession. Lead with that, never with "chain puzzle".
- Fix: (1) feed card shows the current champion name + score + "their ghost will throw boulders at you" + a static
  3-crest/boulder vignette; (2) capture a hero screenshot mid-smash (boulder debris flying toward the crown, combo
  text, score close on the tug bar) and use it as the Devpost thumbnail.

## (c) Daily content depth
- 5 parameter twists (rules.ts TWIST_OVERRIDES) cycle every 5 days. Judging runs 12-09..12-16 = Day 3..Day 10, so a
  judge returning sees the cycle repeat. Twists like `attackBonus: 1` or `startRows: 4` are barely perceptible.
- Same seed for all is the only per-day uniqueness, and players cannot perceive a seed.
- Cheap hooks missing (ranked):
  1. **Royal Decree** (daily seed-specific side objective): pick from a table by dayIndex, e.g. "Make a 4-chain",
     "Smash 8 boulders", "Finish with no column above row 7", "Score 600 using only Calm crests". Shown on start card
     and feed card, checked client-side from existing stats (maxChain, boulders smashed), a checkmark on the result
     card and in shareText. Gives a reason to play even when you cannot take the throne. Effort S-M.
  2. **Hall of Kings**: yesterday's champion + score on today's start card and post title (dailyTitle already
     supports "defend or dethrone X"); a short list of past day champions from existing day:{date}:throne keys. S.
  3. Named day themes are lower value; twist names already serve that role.
  4. Spoiler-free emoji result line (crest emoji per chain step, boulder count) in shareText: makes Siege Log replies
     look like a Wordle thread. S.

## (d) Devpost / README presentation risks
- Title "Throne of Chains" alone is ambiguous (could be a blockchain thing: "Chains" + "Throne"). Add tagline:
  "Daily 45-second siege: beat the champion's ghost, become tomorrow's boss."
- DEVPOST.md opens with "Inspiration ... classic mobile chain-combo match puzzles": the first thing a judge reads
  frames it as a clone. Put a 2-sentence hook + hero image first; move Inspiration down.
- No thumbnail decision recorded; 01-start-card.png is a parchment card (r3 flagged as "stock medieval template").
  Use the mid-smash shot.
- "A careful cheater could still craft a plausible timeline" (Challenges) is honest but invites a fairness deduction on
  a meritocracy-themed game. Shorten to "validated server-side; full replay is next".
- README stale-claim risk: README line 33 says practice is unlimited and offline while DEVPOST says "Three sieges per
  day"; consistent, but the start card shows "Practice mode" + "Retry connection" + "Offline practice" text when
  offline (start.png). Make sure neither link is visible on the live demo post.
- Code repository link still "TBD": rules require README in the app root; a public repo link makes that checkable.

## (e) Rule compliance
- Demo sub must be public and <200 members (rules l.146). Confirm r/throne_of_chains_dev is public, not restricted.
- Do not request publish (respected). "What's next: Publish the app after the contest, as the rules require" —
  rules say "prefer", not require; reword to avoid an inaccurate claim.
- README in app root: present and not the template (OK).
- Template leftovers (snoo.png, unused scenes) still listed as user-deleted in STATUS.md; shipping Snoo asset in a game
  that is not about Reddit is a Polish ding and a cheap fix.
- Devvit rules: app posts stickied comments, replies, sets flair, subscribes on click. Ensure subscribe and share are
  only on explicit user action (they are per README) and dethrone replies are throttled (they are). The
  `Run self-test` mod menu item creates posts/flair on the sub; hide or gate it so it is not visible noise.
- Daily cron posts into the demo sub through 12-16: 8 extra posts is fine, but each new daily post must not bury or
  replace the submitted demo link; the evergreen post must show the current day state.

## Top 6 actions (ranked by expected impact on winning)
1. Feed card + first screen sell the hook: champion name/score, "your run becomes tomorrow's boss", boulder vignette.
   Before freeze. M.
2. Royal Decree daily objective (seeded table, start card + result checkmark + share line). Before freeze. M.
3. Desktop layout: center/scale board, modal must not cover board at 1280x720. Before freeze. S-M.
4. Devpost rewrite: tagline, hook-first paragraph, mid-smash hero thumbnail, drop "careful cheater" line,
   fix "rules require" claim. Text-only, after freeze OK. S.
5. Gentle loss card: cause + one tip, hide zero stats, "Beat the House" consolation; first boulder tip at t=5 s. Before
   freeze. S.
6. Hall of Kings / yesterday's champion line on start card + emoji share line. Before freeze. S.
Also (S, any time): delete template leftovers, hide self-test menu item, confirm demo sub public & <200.
