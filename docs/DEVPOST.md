# Throne of Chains: Devpost draft

Text for the Devpost project page. Sections below the "Page text" heading are meant to be pasted. Anything in square brackets is a placeholder to fill in before submitting.

## Links

- App listing: https://developers.reddit.com/apps/throne-of-chains
- Demo post: [TBD, public post in r/throne_of_chains_dev]
- Video (under 1 minute): [TBD]
- Code repository (optional): [TBD]

---

## Page text

### Inspiration

I grew up on classic mobile match puzzles: drop a piece, pop a group, watch the pieces above fall and set off a chain. The best part was never the score. It was the half second when you see a chain about to happen. The other thing I liked was the light competition. You could not interfere with the other player, but you could see their number and want to beat it.

A daily Reddit game seemed like a good home for that. Everyone gets the same board, so a score means something when you compare it. The question was how to make the comparison feel like a duel instead of a leaderboard. The answer was a castle. The best player of the day holds the throne, and you siege it.

### What it does

Throne of Chains is a 45-second chain puzzle. You tap a column to drop a crest. Three or more matching crests pop, the ones above fall, and a new match makes a chain. Pop again within two seconds to build a speed combo. Every 7 seconds a new row rises from the bottom, and if the board overflows you lose.

You play against a ghost: the recorded run of the day's champion. When the ghost chains, boulders fly in and queue above your board with a 3-second countdown. Your own pops smash queued boulders, one per crest. Whatever is left when the countdown ends drops onto your board. If you finish with a higher score, you take the throne and your run becomes the ghost for the next player.

Around that loop:

- A new post and a new board every day (Day #1 was 2026-12-07).
- A daily twist from a cycle of five: Classic Siege, Rush, Calm Banners, Heavy Boulders, Deep Start.
- Three sieges per day.
- A throne log of recent dethronings, and a top 10 for the day.
- A stickied Siege Log comment on each post. The Share button replies to it with a one-line result from your own account.
- A crown flair for the current champion.
- Daily streaks.
- A house ghost on the throne at the start of every day, so the first player always has an opponent.

### How we built it

- **Devvit Web** with an inline splash post and an expanded game view.
- **Phaser 4** for the game scene. Crest art is drawn in code, with a color and a shape for each crest so the game is playable without telling colors apart. Sound is generated with the Web Audio API.
- **A pure TypeScript engine** in `src/shared`. It runs on a fixed tick, uses integer scoring, and takes its rules and seed as inputs. Because the same code runs on the client and the server, a day's board is the same everywhere.
- **Ghosts as timelines.** A ghost is a short list of events (time, chain length, score after) rather than a recording of taps. The client turns it into boulder attacks using the rules. A ghost run stays valid when it becomes the next player's opponent, with no replay of replays.
- **Hono** routes on the server, **Redis** for the throne, plays, leaderboard, log, streaks and run records. Throne changes use a watched transaction so two players finishing at the same time cannot both take the throne from the same ghost.
- **A bot** that plays the house ghost from the day's seed. I tuned it against a simulation script so that a typical player has a fair chance of beating it.
- **Server checks** on every submitted run (see Challenges).
- A scheduled job creates the daily post, and a moderator menu item creates one by hand.

### Challenges

- **Making the ghost visible.** A score race against a number is not much of a duel. The boulders came from asking what a chain by the opponent should look like on my board. Making them readable in a few seconds of video took several passes.
- **Balance.** Chains are rare on a random board, so each day's opening board comes from hand-made templates with a guaranteed early chain. The house bot was tuned in simulation, then checked by hand on a phone.
- **Trusting the client.** The server does not replay a player's taps. It checks that a timeline is plausible: the rules version matches, times and scores only increase, chain length and score gain per event stay within what the rules allow, and a run can only be submitted once. This stops obvious tampering but is not a full re-simulation. A full replay on the server is the next step if the game gets real traffic.
- **Throne races.** Two players can finish against the same champion at the same moment. The throne update is a compare-and-set that retries on conflict, and a player who beats an outdated champion only takes the throne if their score also beats the new one.
- **Playing in a feed.** The inline post has to load quickly and open the expanded view from a single tap, so the splash is a small page of its own.
- **Reddit features that need real accounts.** Stickied comments, user flair, sharing as the user and subscribing depend on permissions that I could only fully check on a phone with a real account. [Fill in what was confirmed before submitting.]

### Accomplishments

- A complete loop in one tap: start, play 45 seconds, see a result, share it, play again.
- The ghost duel works as a feature and not only a score comparison. You can see the champion's chains arrive and respond to them.
- A new board and twist every day, a persistent throne, and a log and flair that give the subreddit something to talk about.
- A deterministic engine with unit tests, shared by client and server.

### What we learned

- Showing the opponent's play beats showing the opponent's score. The boulders do more for the game than any number on screen.
- Storing events instead of inputs keeps ghosts small and makes throne handover simple.
- Splitting a Devvit post into a small inline splash and an expanded game view keeps the feed fast.
- Reddit-side features (flair, comments, subscribe) need testing with a real device and account early. Headless tools are blocked.

### What's next

- Re-simulate submitted runs on the server.
- A per-subreddit throne, so each community has its own champion.
- More twists, and a weekly twist that changes the board shape.
- Per-day archives of past champions and their best chains.
- Publish the app after the hackathon, as the rules require.

---

## Judging criteria mapping (for the author, not for the page)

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
  - No leftover template scenes or assets in the build. [Check: Boot, Game, GameOver, MainMenu, Preloader scenes and `public/snoo.png` are noted as template leftovers in STATUS.md.]
- [ ] **Reddit-y**
  - Stickied Siege Log thread, share as the user, champion flair, subscribe button, throne log.
  - Community goal: everyone fights for one throne per day.
  - Avoid claiming Reddit themes beyond that. The theme is a castle, not karma or Snoo.
- [ ] **Daily content**
  - New seed and twist every day, five-day twist cycle, three sieges per day.
  - Scheduled daily post at 00:05 UTC. [Check: cron timezone on a real device.]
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
