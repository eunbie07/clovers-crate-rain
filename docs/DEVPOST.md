# Clover's Crate Rain: Devpost text

## Pitch

You are Clover, a rabbit standing on a stack of crates in a garden planter. In your first ten seconds you tap a column to hop. The next crate follows Clover, locks onto his column and falls after a short warning. You place crates with your own body, then hop out of the way. The rival is the current Top Hopper's real recorded run, shown as Bramble the fox on the planter rim. Beat their score in 45 seconds and you hold the Golden Carrot, and your run is the one everyone else races. It is a Reddit game because the rival is a redditor and the comments keep score.

## How to play

1. Tap a column to hop there. The next crate hangs above Clover, follows him and locks onto his column.
2. Leave before it lands, or get bonked (one second stunned, combo lost).
3. Three or more matching crates that touch pop, and falls can chain.
4. Bramble's chains arrive as acorns. Your own chains crack them first.
5. Higher score at 45 seconds wins. The last 10 seconds score x1.5.

## What makes it Reddit-y

- You race a real person's recorded run. Each day starts with a bot run held by Bramble, so the first player has someone to beat.
- A stickied Garden Gossip comment sits on each post. The app replies when the Golden Carrot changes hands (first 5 a day, then at most one an hour), when the day's run count hits 5, 10, 25, 50, 100, 250, 500 or 1000, and at day close (02:05 UTC).
- Post to comments puts a one-line result under Garden Gossip from your account, only on press. The server writes the line from what it recorded.
- Today's holder gets the flair "Top Hopper". It comes off when a new day starts.
- Streaks count UTC days: Sprout at 3, Gardener at 7, Harvest Keeper at 14.

## Daily content

- A new post at 00:05 UTC, with one seed for everyone.
- A twist on a 5-day cycle: Sunny Day, Mole Day, Three Kinds Day, Acorn Season, Messy Shed.
- A small optional goal, 3 ranked runs a day, and a Hall of Hoppers for each day's Top Hopper.

## How it was built

Devvit Web, Hono, Redis, TypeScript. The server and the deterministic engine (`src/shared/engine`) come from Throne of Chains (scoring, daily seeds, ghost storage, comment logic). A ghost is a short list of chain events, not taps.

New here:
- **Input model.** `src/rabbit/run.ts` sits over the engine. A crate commits to the rabbit's column and lands at least 0.7 s later. Acorns follow him until just before impact. The engine still scores every landing.
- **3D view.** Three.js, with art drawn in code and synthesized sound. It needs WebGL and has no 2D fallback. Without WebGL it shows a card saying so.

## Challenges

- **Fair homing.** Crates and acorns that always track you cannot be dodged. I added a guaranteed warning and a lock moment, and tuned both with bot players. I have no real-player data yet.
- **Trust.** The server does not replay inputs. It checks that a timeline is possible: rules version, times and scores that only rise, event spacing, chain and score ceilings, and a final score matching the last event. A determined cheater could pass these checks.

Checks: 124 unit tests pass. A 14-check server self-test runs on my dev subreddit.

## What's next

- Server-side re-simulation of runs. This is the main gap.
- The app is on my test subreddit only, unpublished.

## How it differs from my other entry

- Throne of Chains is 2D, and you tap a column to drop a piece. Here you are the piece: you hop, and the crate follows you.
- The server and engine are shared. The input model, view, theme and rival are new.

## Links

- App listing: TBD
- Subreddit / post: TBD
- Video: TBD
- Repo: TBD
