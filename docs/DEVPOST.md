# Clover's Crate Rain: Devpost text

Paste each block into the matching Devpost field.

## Elevator pitch

You're not dropping the crates. You're the target.
Beat the holder. Become the next rival.

You do not drop the crates here, you are the target. Crates chase Clover the rabbit, and you lure them into matches and hop away before they land. Beat today's holder of the Golden Carrot (outscore them without overflowing the planter) and your run becomes the next player's rival.

**Short version (if the field is length-limited):** You're the target. Lure falling crates into matches, hop away, and beat today's Reddit champion. Win the Golden Carrot and your run becomes the next player's rival.

## Tagline options (pick one, each under 60 characters)

1. You're not dropping the crates. You're the target.
2. Dodge the crates. Beat the last player's run.
3. A rabbit, falling crates, and a rival from Reddit.

## Inspiration

Most falling-block games hand you the crate. I wanted to flip that: you are the one being aimed at, and you use it. On Reddit the holder is a real username, and the person after you races what you just did.

## What it does

- **Lure and dodge.** You place nothing. Tap a column and Clover hops there. The next crate follows him, locks on after a short warning, and drops where he was. Three or more matching crates that touch pop (three crate kinds from Dec 9 UTC: blueberry, turnip and clover; a crate every 2 seconds), and what sits above falls and can chain. The rival's chains send acorns at you; your pops during the 3-second warning crack them. Your chains never send acorns at the rival.
- **Race today's holder.** You race their run: their score pace and the acorns their chains send at you. Outscore them within 45 seconds and finish without the planter overflowing, and you hold the Golden Carrot; your run is what the next player races. An overflow run still ranks on the leaderboard but cannot take the Carrot.
- **Daily.** A new post at 00:05 UTC with one seed for everyone. A twist on a 5-day cycle (Sunny Day, Mole Day, Lazy Mole Day, Acorn Season, Messy Shed). 3 ranked runs a day, then an unranked Practice mode that sends nothing. A streak counted in UTC days (Sprout at 3, Gardener at 7, Harvest Keeper at 14). Sundown: the last 10 seconds score x1.5 for you and the rival.
- **Reddit features that are implemented:**
  - A win reads "You beat u/name!" first; the Golden Carrot, its sound and the Top Hopper flair come only after the server confirms the takeover.
  - The holder is shown as u/name on the feed card, and with their avatar on the start sheet.
  - Post to comments puts a one-line result, naming the player you beat, under the day's Garden Gossip comment from your own account, only when you press it.
  - The app replies in a pinned Garden Gossip thread when the Golden Carrot changes hands, at run-count milestones and at day close.
  - The current holder gets the "Top Hopper" flair. The daily post is created by a scheduled job.

| Judging criterion | What answers it |
|---|---|
| Delightful UX | You are the target, so the first ten seconds teach themselves. Crates differ in shape as well as color. The warning and lock cue is shown beside the column. |
| Polish | Three.js garden with code-drawn characters, synthesized music that builds across the run, pop effects that grow with chain length, a loss card that leads with something you achieved, first-run cues shown one at a time, and a frame-time guard for slow phones. |
| Reddit-y | Real usernames as rivals, avatars, flair, Garden Gossip thread, one-tap post to comments. |
| Daily content | New post and seed each day, 5-day twist cycle, 3 ranked runs, streaks, Sundown. |

## How we built it

Devvit Web with a Hono server and Redis. 177 unit tests pass (`npm run test:unit`). Everyone gets the same daily puzzle: the engine in `src/shared/engine` is deterministic with integer scoring, so the same rules and seed give the same planter on every phone. Crates that chase you, warn and lock come from the rabbit layer in `src/rabbit/run.ts`, which handles homing, the lock and the hop. Two players finishing at once still get one consistent holder, because the takeover uses a Redis compare-and-swap. The view is Three.js; the 3D models, characters and textures are drawn in code, and music and sound effects come from Web Audio. The only bundled third-party asset is the Fredoka font (@fontsource/fredoka, SIL Open Font License 1.1). No AI-generated images are shipped.

## How it differs from our other entry

Throne of Chains ([repository](https://github.com/eunbie07/throne-of-chains)) is a separate 2D entry. It shares the original match-and-chain engine core and server patterns with Clover's Crate Rain. Clover's Crate Rain has its own repository, its own 3D client, characters, music, rules and tuning, and a different core loop: you lure and dodge homing crates instead of placing pieces.

## Playtest notes

A 3 to 5 person playtest on the earlier rules found the controls clear and asked for more pops. That led to the Dec 9 rules (version r3): three crate kinds instead of four and a 2.0 second crate beat. In a bot model of a slow beginner, pops per run went from about 7 to about 12, and random hops score under 30% of a simple matching player. Those two numbers come from bots, not from human players.

TBD (owner): result of the Dec 9 human retest

## Challenges we ran into

- **Fair homing.** Crates that always track you cannot be dodged, so there is a guaranteed warning and a lock moment, tuned with bot players.
- **Too few pops for beginners.** See the playtest notes.

## Accomplishments that we're proud of

- A rival that is a real person's run, with a daily loop around it, working end to end on a live subreddit.
- A full 3D game, characters and music, all generated in code.
- A server that runs the takeover, flair, comment thread and daily post with no moderator work.

## What we learned

- Telling players they are the target is a better tutorial than text.
- Bots find balance problems fast; only real players show whether it is fun.
- A name and an avatar next to a score make people care about beating it.

## What's next

- Re-simulate runs on the server instead of checking plausibility.
- More rival types and twists.
- Publish the app beyond my test subreddit.

## Built with

Devvit Web, Hono, Redis (Devvit), three.js, Web Audio API, TypeScript, Vite.

## Links (owner fills the TBD items before submitting)

- App listing: https://developers.reddit.com/apps/crate-rain
- Demo post in r/crate_rain_dev: TBD (paste the link of the Day post)
- Video: TBD (paste the YouTube Unlisted URL)
- Repository: https://github.com/eunbie07/clovers-crate-rain

## Known limits

- Server validation is plausibility checking, not re-simulation of the run. A determined cheater could pass it.
- The rival is the holder's score pace and chain acorns, not a replay of their inputs.
- The r3 tuning numbers above come from bot models; the human retest is pending.
- The app runs on my test subreddit only.
