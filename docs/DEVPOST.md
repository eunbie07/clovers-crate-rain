# Throne of Chains: Devpost text

**Tagline for the page:** Beat the champion's ghost in 45 seconds and you become the ghost.

Sections under "Page text" are meant to be pasted into Devpost. The last section is private.

## Links

- App listing: https://developers.reddit.com/apps/throne-of-chains
- Demo post: https://www.reddit.com/r/throne_of_chains_dev/comments/1yenpql/
- Video (under 1 minute): TBD (YouTube)
- Code repository (optional): TBD

---

## Page text

### What it does

Throne of Chains is a 45-second chain puzzle inside a Reddit post. Tap a column to drop a crest. Three matching crests that touch will pop, the ones above fall, and a new match makes a chain.

You play against the champion's ghost, the recorded run of whoever holds the throne. Every time the ghost chained, boulders come flying at you. They sit above your board for 3 seconds, and each crest you pop in that window smashes one. The rest land on you. Meanwhile a new row rises every 7 seconds, and if your board overflows you're out.

Beat the ghost's score and you take the throne. Your run becomes the ghost for the next person.

The day starts with Old Garran on the throne. He's a bot I tuned to be beatable, so the first player of the day has someone to fight. Launched Dec 7, 2026.

Around that:

- A new post every day at 00:05 UTC, same seed for everyone, and a twist from a 5-day cycle.
- 3 sieges a day, a throne log, a top 10 and a small optional goal.
- A stickied Siege Log comment. The app replies when someone gets dethroned, and Share posts your result from your own account when you tap it.
- Crown flair for the champion, and daily streaks.

### Inspiration

I grew up on mobile chain-combo puzzles. My favorite moment in them was the half second where you could see a chain about to go off and couldn't stop it.

A daily post gives everyone the same board, but a leaderboard is just numbers. I wanted to see the other person play.

### How I built it

Devvit Web, Phaser 4, Hono and Redis. Art is drawn in code and sound is synthesized, so there are no asset files.

The engine is plain TypeScript in `src/shared` and runs on both client and server. Fixed tick, integer scoring, so a day's board is identical on every phone.

A ghost is a short list of events (time, chain length, score), not taps. The client rebuilds the attacks from it. The throne is a Redis compare-and-set, so two people finishing at once can't both take it.

Some numbers and why:

- **45 seconds.** About six rows rise in that time, which is enough pressure to matter. And three tries fit in one scroll break.
- **Rows rise on a clock, not on moves.** My first version raised a row every 4 moves. In my balance sim a careful bot got knocked out 95% of the time, usually around 14 s. Fast tappers drowned themselves.
- **8-second grace before the first volley.** You need a moment to read the board before anything flies at you.
- **The house ghost thinks about 5 seconds per move.** It speeds up when it has an attack ready, so it still throws boulders.

What I cut: two-piece drops with rotation (too fiddly on a phone), a "chain freeze" that paused the clock during chains (it made the two clocks disagree), and a +300 parry bonus (people with more incoming attacks could farm it). Smashing a boulder is its own reward now.

### Challenges

Honestly the first house ghost was way too strong. It thought about 1 second per move and played a 2-ply search. When I ran simulated newcomers against it they won somewhere between 0 and 15% of the time. On top of that the first volley could land at 2.6 seconds, before you'd even figured out where to tap. That's a terrible first game. So I added the 8-second grace, spaced out early volleys so they arrive at least a cooldown apart, warned about the first one a countdown early, and slowed the ghost to about 5 s per move with some deliberate second-best moves. A simulated casual player (about 1.2 s per move) now wins about 57% of the time, and a beginner who misplays wins about 39%. Those are sim numbers, not real players.

Trusting the client was the other hard part. The server doesn't replay taps. It checks that a submitted timeline is possible: right rules version, times and scores never go backwards, events not too close, chain and score under the ceiling the rules allow. A full replay is still on my list.

### Accomplishments

The duel works. You see the champion's chains hit your board and you fight them off.

A server self-test passes 10 of 10 checks on my test subreddit, including the stickied comment, the flair and the Redis compare-and-set. 55 unit tests pass.

### What I learned

Watching the opponent play is way more interesting than seeing their score. And new players need a quiet start. The grace period and a weaker Old Garran changed first games more than any scoring tweak I tried.

### What's next

Re-simulate submitted runs on the server. A throne per subreddit. More twists. For now it runs on my test subreddit (under 200 members) and isn't published.

---

## Private author checklist (not for the page)

Verification status behind the public text:

- Verified by the server self-test on r/throne_of_chains_dev (10/10): post creation, stickied comment, champion flair, Redis compare-and-set.
- NOT verified on a device: sharing as the user (`runAs: USER`; before approval it may post from the app account) and the subscribe button. The public text describes both as features, so test them on a phone before submitting.
- NOT verified: daily cron timezone.
- The 57% / 39% win rates and the early 0-15% come from simulation (tools/house-bot-eval.ts), not from real players.
- Old Garran: another agent is renaming HOUSE_NAME in src/shared/api.ts. Confirm it shipped before pasting.

## Judging criteria mapping

Judging: Stage One is pass/fail on theme and proper Devvit use. Stage Two weighs four criteria equally. Ties are broken in the order below, so UX comes first.

- [ ] **Delightful UX**
  - Start card shows only name, day, twist, champion, sieges today, streak, three how-to lines and one button.
  - One result card, with the next actions on it (play again, share, join).
  - Crests differ by color and shape.
  - Check on a phone: board fills the screen, nothing is clipped, first pop within 5 seconds.
- [ ] **Polish**
  - README is no longer the template (Devvit rejects the template README).
  - Example post is understandable without reading the docs.
  - Both the splash and game view work on a small viewport.
  - No leftover template scenes or assets in the build. Check: Boot, Game, GameOver, MainMenu, Preloader scenes and `public/snoo.png` are template leftovers (STATUS.md); the user deletes them.
- [ ] **Reddit-y**
  - Stickied Siege Log thread with dethrone replies, daily recap and finale, share as the user, champion flair, streaks, subscribe button, throne log.
  - Community goal: everyone fights for one throne per day.
  - Avoid claiming Reddit themes beyond that. The theme is a castle, not karma or Snoo.
- [ ] **Daily content**
  - New seed and twist every day, five-day twist cycle, three sieges per day.
  - Scheduled daily post at 00:05 UTC. Cron timezone is not yet confirmed on a device.
  - Demo post stays alive through 2026-12-16.

Required items before 2026-12-09 11:00 KST:

- [ ] App listing link
- [ ] Public demo post in a subreddit with fewer than 200 members
- [ ] English description (this page)
- [ ] README.md in the repo root
- [ ] Video under 1 minute, public on YouTube or Vimeo, recorded on a device (optional but recommended)
- [ ] Code repository link (optional)
- [ ] Feedback survey (optional, separate award)
- [ ] Do not request a public app publish before the contest ends
- [ ] No third-party names, characters, art or sound. The text above does not name any other game.
