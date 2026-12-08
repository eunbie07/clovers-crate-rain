# Clover's Crate Rain: Devpost text

Paste each block into the matching Devpost field.

## Tagline options (pick one, each under 60 characters)

1. You're not dropping the crates. You're the target.
2. Dodge the crates. Beat the last player's run.
3. A rabbit, falling crates, and a rival from Reddit.

## Elevator pitch

You are Clover the rabbit on a stack of garden crates, and the crates home in on you: lure one, dodge it, and match what lands for chains. Beat today's holder of the Golden Carrot and your recorded run becomes the next player's rival.

## Inspiration

Most falling-block games give you the crate. I wanted to flip that: you are the one being aimed at, and you use that. The idea that a post can hold a rival you actually meet came from Reddit itself. The holder is a real username, and the person after you will race what you just did.

## What it does

- **Lure and dodge.** You do not place crates. Tap a column and Clover hops there. The next crate follows him, locks on after a short warning, and drops. You hop away and it lands where he was. Three or more matching crates that touch pop (three crate kinds from Dec 9 UTC: blueberry, turnip and clover; a crate every 2 seconds), and what sits above falls and can chain. The rival's chains send acorns at you; your pops during the 3-second warning crack them. Your chains never send acorns at the rival.
- **Beat today's holder and your run becomes the next player's rival.** You race the holder's run: their score pace, and the acorns their chains send at you. Beat their score in 45 seconds and you hold the Golden Carrot.
- **Daily.** A new post every day at 00:05 UTC with one seed for everyone. A twist on a 5-day cycle (Sunny Day, Mole Day, Lazy Mole Day, Acorn Season, Messy Shed). 3 ranked runs a day, then an unranked Practice mode that sends nothing. A streak counted in UTC days (Sprout at 3, Gardener at 7, Harvest Keeper at 14). Sundown: the last 10 seconds score x1.5 for you and the rival.
- **Reddit features that are implemented:**
  - A win reads "You beat u/name!" first; the Golden Carrot, its sound and the Top Hopper flair come only after the server confirms the takeover.
  - The holder is shown as u/name on the feed card, and with their avatar on the start sheet.
  - Post to comments puts a one-line result under the day's Garden Gossip comment from your own account, only when you press it. It names the player you beat.
  - The app replies in a pinned (stickied) Garden Gossip thread when the Golden Carrot changes hands, at run-count milestones and at day close.
  - The current holder gets the "Top Hopper" flair.
  - The daily post is created automatically by a scheduled job.

| Judging criterion | What answers it |
|---|---|
| Delightful UX | You are the target, so the first ten seconds teach themselves. Crates differ in shape as well as color. The warning and lock cue is shown beside the column. |
| Polish | Three.js garden with code-drawn characters, synthesized music that builds across the run, pop effects that grow with chain length, a result card whose loss state leads with something true you achieved (a new best, a chain, lasting all 45 seconds), first-run cues that appear one at a time at the moment each thing happens, and a frame-time guard that lowers the render resolution on slow phones. The music follows the game clock. |
| Reddit-y | Real usernames as rivals, avatar, Top Hopper flair, Garden Gossip thread, one-tap post to comments. |
| Daily content | New post and seed each day, 5-day twist cycle, 3 ranked runs, streaks, Sundown. |

## How we built it

Devvit Web with a Hono server and Redis. 176 unit tests pass (`npm run test:unit`). The game view is Three.js, and the 3D models, characters and textures are drawn in code, and music and sound effects are generated with Web Audio. The only bundled third-party asset is the Fredoka UI font (three weights, from @fontsource/fredoka, SIL Open Font License 1.1). No AI-generated images are shipped. The engine in `src/shared/engine` is deterministic and uses integer scoring, so the same rules and seed give the same planter on every phone. The rabbit layer in `src/rabbit/run.ts` sits on top of the engine and handles homing, the lock and the hop.

## How this relates to my other entry

I am also submitting Throne of Chains (r/throne_of_chains_dev), a 2D game. The two share the match and chain engine and the server design for the holder takeover. They differ in how you play: in Throne of Chains you place crates; here you place nothing, the crates home in on the rabbit, and you lure and dodge them. The run layer, the 3D view, the characters, the music and the rules tuning are new in this entry.

## Challenges we ran into

- **Fair homing.** Crates that always track you cannot be dodged. I added a guaranteed warning and a lock moment, and tuned them with bot players.
- **Too few pops for beginners.** See the playtest notes below.
- **Trust.** Server validation is plausibility checking, not re-simulation of the run. A determined cheater could pass it.

## Playtest notes

First-time players understood the controls but wanted more pops. So the rules from Dec 9 (version r3) use three crate kinds instead of four and a 2.0 second crate beat. In a bot model of a slow beginner, pops per run went from about 7 to about 12, and mindless play (random hops) scores under 30% of a simple matching player. These numbers come from bot models, not from human players.

## Accomplishments that we're proud of

- A rival that is a real person's run, with a daily loop around it, working end to end on a live subreddit.
- A full 3D game, characters and music, all generated in code.
- A server that handles the takeover, the flair, the comment thread and the daily post without a moderator doing anything by hand.

## What we learned

- Telling players they are the target is a better tutorial than text.
- Tuning against bots finds balance problems fast, but only real players show whether it feels fun.
- On Reddit, a name and an avatar next to a score make people care about beating it.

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
- Repository: https://github.com/eunbie07/throne-of-chains/tree/garden
