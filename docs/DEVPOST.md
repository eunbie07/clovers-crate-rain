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
