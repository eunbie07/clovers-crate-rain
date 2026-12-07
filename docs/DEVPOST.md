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

Throne of Chains is a 45-second chain puzzle inside a Reddit post. Tap a column to drop a crest. When three matching crests touch they pop, everything above falls, and a new match makes a chain.

You're never playing alone, though. The champion's run plays back as a ghost, and every time it chained, boulders come flying at you. They hang above your board for 3 seconds, and each crest you pop in that window smashes one, so whatever you can't clear lands on your stack. A row also rises every 7 seconds, and if the board overflows you're out. Beat the ghost's score and you take the throne, and your run becomes the next person's ghost.

Each day starts with Old Garran on the throne, a bot I tuned to be beatable so the first player of the day has somebody to fight. Day 1 was Dec 7, 2026.

A new post goes up daily at 00:05 UTC, same seed for everyone, with a twist from a 5-day cycle (on Sappers days a row rises every 6 seconds instead of 7). You get 3 sieges a day. The result card shows the throne log and top 10, and each day has a small optional goal. A stickied Siege Log comment gets a reply from the app whenever someone is dethroned, and tapping Share posts your result there from your own account. The champion gets a crown flair, and streaks are tracked.

### Inspiration

I grew up playing chain-combo puzzles on my phone, and my favorite part was the half second where you can see a chain lining up and know it's going off whether you like it or not. Daily posts give everybody the same board, but all you see of the others is a number, and I wanted to feel their chains land on my side.

### How I built it

It's Devvit Web with Phaser 4, Hono and Redis. Art is drawn in code and the sound is synthesized, so there are no asset files (which is why every boulder is the same grey blob, and I've decided that's a style).

The engine is plain TypeScript in `src/shared`, shared by client and server, with a fixed tick and integer scoring so a day's board is identical on every phone. A ghost is stored as a short list of events (time, chain length, score) instead of taps, and the client rebuilds the attacks from it. Taking the throne is a Redis compare-and-set, so two people finishing at once can't both end up on it.

A run is 45 seconds because that's about six rising rows, enough pressure to matter, and three tries still fit in a scroll break. Rows rise on a timer because my first version raised one every 4 moves, and in my balance sim a careful bot got knocked out 95% of the time, usually around 14 seconds in, while fast tappers drowned themselves. Old Garran thinks about 5 seconds per move but speeds up when he has an attack ready.

Two-piece drops with rotation were too fiddly on a phone, and a "chain freeze" that paused the clock during chains made the two clocks disagree. I also dropped a +300 parry bonus once I realized people with more incoming attacks could farm it.

### Challenges

The first house ghost was way too strong. It thought for about 1 second per move with a 2-ply search, and simulated newcomers beat it only 0 to 15% of the time. The first volley could also land at 2.6 seconds, before you knew where to tap. So I made the ghost hold its fire for the first 8 seconds, spaced early volleys at least a cooldown apart, warned about the first one a countdown early, and slowed the ghost to about 5 seconds per move with some deliberately second-best moves. In simulation a casual player (about 1.2 seconds per move) now wins about 57% of the time, and a beginner who misplays about 39%. I don't have real-player numbers yet.

Trusting the client was the other hard part. The server doesn't replay taps, it checks that a submitted timeline is possible: the rules version matches, times and scores never go backwards, events aren't too close together, and chain and score stay under what the rules allow. A full replay is still on my list.

### Accomplishments

The duel works, which I honestly wasn't sure about at first. On my test subreddit a server self-test passes 10 of 10 checks, including the stickied comment, the flair and the Redis compare-and-set, and all 55 unit tests pass.

### What I learned

Watching your opponent play is far more interesting than seeing their score. New players also need a quiet start, and the grace period plus a gentler Old Garran did more for first games than any scoring tweak I tried.

### What's next

Next I'd like server-side re-simulation of runs, then a throne per subreddit and more twists. For now it's installed on my test subreddit, which has under 200 members, and the app isn't published.
