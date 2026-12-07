# Throne of Chains: Devpost text

**Tagline for the page:** The champion's ghost hurls boulders at you, and your run becomes the next challenger's boss.

Sections under "Page text" are meant to be pasted into Devpost. The last section is private.

## Links

- App listing: https://developers.reddit.com/apps/throne-of-chains
- Demo post: https://www.reddit.com/r/throne_of_chains_dev/comments/1yenpql/
- Video (under 1 minute): TBD (YouTube)
- Code repository (optional): TBD

---

## Page text

### What it does

Throne of Chains is a 45-second chain puzzle. You tap a column to drop a crest. Three or more matching crests pop, the ones above fall, and a new match makes a chain. Pop again within two seconds for a speed combo. A new row rises from the bottom every 7 seconds, and if the board overflows you lose.

You play against a ghost: the recorded run of the day's champion. When the ghost chains, boulders fly in and queue above your board with a 3-second countdown. Your own pops smash queued boulders, one per crest. Leftovers drop onto your board when the countdown ends. The ghost holds its fire for the first 8 seconds, so you can read the board first. If you finish with a higher score, you take the throne and your run becomes the ghost for the next player.

Around that loop:

- A new post and board every day (Day #1 was 2026-12-07), plus a throne log and top 10.
- A daily twist from a cycle of five: Classic Siege, Rush (a row every 6 seconds), Calm Banners, Heavy Boulders, Deep Start.
- Three sieges per day.
- A stickied Siege Log thread on each post. The app replies there on dethronings, posts a daily recap, and closes each day with a finale. The Share button posts your result from your own account, only when you tap it.
- A crown flair for the current champion.
- Daily streaks on consecutive UTC days.
- A house ghost on the throne at the start of every day, so the first player always has an opponent. It is tuned for newcomers: in simulation a casual player (about 1.2 s per move) beats it about 57% of the time.
- Auto-pause when you switch tabs.

### Inspiration

As a kid I played classic mobile chain-combo match puzzles. The best part was the half second when you could see a chain about to happen.

A daily Reddit game seemed like a good home for that. Everyone gets the same board, so scores compare fairly. To make it feel like a duel and not a leaderboard, I made it a castle: the best player of the day holds the throne, and you siege it.

### How we built it

- **Devvit Web** with an inline splash post and an expanded game view.
- **Phaser 4** for the game scene. Art is drawn in code, and each crest has its own color and shape. Sound is generated with Web Audio.
- **A deterministic TypeScript engine** in `src/shared`. It uses a fixed tick and integer scoring, and runs on both client and server, so a day's board is the same everywhere.
- **Ghosts as timelines.** A ghost is a short list of events (time, chain length, score after) instead of a recording of taps. The client turns it into boulder attacks.
- **Hono** server routes and **Redis**. Throne changes use a watched transaction, so simultaneous finishers cannot both take the throne.
- **A house bot** plays the house ghost from the day's seed, tuned with a simulation script.
- **Scheduled jobs** create the daily post and post the day-close finale. Moderator menu items create a post by hand and run a server self-test.

### Challenges

- **Making the ghost visible.** A score race against a number is not much of a duel, so the opponent's chains arrive as boulders.
- **Fairness to newcomers.** Early playtests were harsh. I added the 8-second grace period, spaced out the volleys, and retuned the house bot until a casual player wins more often than not.
- **Trusting the client.** The server does not replay taps. It validates the submitted timeline: the rules version matches, times and scores only increase, events are spaced no closer than the rules allow, the event count and the total score stay under a ceiling the rules imply. This is validated server-side; a full input replay is next.
- **Flaky connections.** Submitting a run is resumable. If a request fails or times out, the retry finishes the remaining steps without recording the run twice.
- **Throne races.** The throne update is a compare-and-set that retries on conflict. A player who beat an outdated champion only takes the throne if they also beat the new one.

### Accomplishments

- The ghost duel works as a feature and not only a score comparison. You can see the champion's chains arrive and respond to them.
- A daily board and twist, a persistent throne, and a Siege Log, flair and streaks for the subreddit to talk about.
- The server self-test passes 10 of 10 checks on the real test subreddit, including the stickied comment, flair and the Redis compare-and-set.
- 50 unit tests on the shared engine.

### What we learned

- Showing the opponent's play beats showing their score.
- Storing events instead of inputs keeps ghosts small and throne handover simple.
- New players need a quiet start. The grace period and a weaker house ghost mattered more than any scoring change.

### What's next

- Re-simulate submitted runs on the server.
- A throne per subreddit.
- More twists, and archives of past champions.
- Keep it running on the test subreddit. The app is uploaded and installed on a subreddit with fewer than 200 members, and is not published.

---

## Private author checklist (not for the page)

Verification status behind the public text:

- Verified by the server self-test on r/throne_of_chains_dev (10/10): post creation, stickied comment, champion flair, Redis compare-and-set.
- NOT verified on a device: sharing as the user (`runAs: USER`; before approval it may post from the app account) and the subscribe button. The public text describes both as features, so test them on a phone before submitting.
- NOT verified: daily cron timezone.
- The 57% win rate comes from the simulation script (casual player, about 1.2 s per move), not from real players.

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
