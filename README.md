# Clover's Crate Rain

**Lure. Dodge. Match. Become the rival.**

![Clover's Crate Rain promotional poster](docs/promo/promo-poster-1500x1000.png)

[Play on Reddit](https://www.reddit.com/r/crate_rain_dev/) | [App listing](https://developers.reddit.com/apps/crate-rain) | [Trailer](https://www.youtube.com/watch?v=em5eIRhV7PY)

## What makes it different

You do not drop the crates. You are the target. Crates follow Clover; lure them into matches, then hop away before they land. Beat today's holder and your run becomes the next player's rival.

## Gameplay

<table>
<tr>
<td><img src="docs/shots-garden/gallery-4-sundown-390x844.png" width="240" alt="Sundown, the last 10 seconds of a run"></td>
<td><img src="docs/shots-garden/gallery-5-result-390x844.png" width="240" alt="Result card after a run"></td>
<td><img src="docs/shots-garden/gallery-1-start-390x844.png" width="240" alt="Start screen"></td>
<td><img src="docs/shots-garden/gallery-2-cue-390x844.png" width="240" alt="A crate locking onto Clover's column"></td>
</tr>
</table>

These are real in-game screenshots. User names and scores in them are harness stub values. The poster above is promotional art, not a game screen.

## About

A 45-second daily duel that lives inside a Reddit post. You are Clover the rabbit, standing on a stack of produce crates in a garden planter. You place crates with your own body: the next crate follows Clover, locks onto his column and drops after a short warning, so you hop out of the way. You race the current Top Hopper's real recorded run, shown as Bramble the fox on the planter rim, and every chain they made comes at you as acorns. Their score is shown live. The subreddit's Garden Gossip comment thread narrates the day: Golden Carrot changes, run-count milestones and a closing recap.

If you outscore the Top Hopper in 45 seconds and finish without the planter overflowing, you take the Golden Carrot and your run becomes the one the next person has to beat. An overflow run still ranks on the leaderboard but cannot take the Carrot.

I built it on Devvit Web for the Reddit Game of the Day Hackathon. It is a separate entry from Throne of Chains and reuses that project's server and deterministic engine; what is new is the input model (you are the piece) and the 3D view. The game is 3D (Three.js) and needs WebGL. There is no 2D fallback: without WebGL it shows a card saying so. Day 1 is Dec 8, 2026 (UTC), the launch day, and Dec 9 is Day 2 (the rules and seeds count from Dec 7, which also shows as Day 1). It runs on my test subreddit, r/crate_rain_dev (under 200 members), and isn't published.

## How to play

1. Open the post and tap **Start hopping**.
2. Tap a column and Clover hops there. The next crate follows him, locks onto his column and falls about 0.7 seconds later.
3. Stand under a falling crate and you get bonked: 1 second stunned and your combo resets. Never a knock-out.
4. Three or more matching crates that touch (up, down, left, right) pop. Whatever sits above falls, and if that makes a new match, it chains.
5. Pop again within 2 seconds of your last pop and you build a speed combo, up to 4 stacks.
6. A new row of soil pushes up from the bottom every 7 seconds. Overflow the planter and your run ends.
7. When the rival makes a chain of 2 or more, acorns queue above the planter with a 3-second warning. Each step of a chain you make in that window cracks more of them: 1, then 2, then 3. Whatever is left drops on you.
8. The rival doesn't throw for the first 8 seconds.
9. The last 10 seconds are Sundown: every pop scores x1.5, for you and the rival alike.

Rules 7 and 9 belong to rules version `r3`, which starts on Dec 9, 2026 (UTC). `r3` also has 3 kinds of crate instead of 4 and drops a crate every 2 seconds instead of every 1.68, so pops come about twice as often for a new player, and chains score more (x2.5, x4, x5.5, x7 for steps 2 to 5). Dec 7 and 8 stay on `r2`: 4 kinds, no Sundown, each popped crate cracks one acorn, and slightly different throw sizes. `src/shared/engine/rules.ts` picks the version from the day.
10. At 45 seconds the higher score wins. Ties go to the Top Hopper.

Crates differ in shape as well as color, so you can play without telling the colors apart.

## The daily part

- A scheduled job makes a new post at 00:05 UTC. Mods can also do it by hand from the subreddit menu ("Create today's post"). If the scheduled post fails, the game retries it later that day, at most once per 10 minutes, and never posts a second one for the same day.
- Everyone gets the same seed, so the opening planter and the crate sequence are identical for every player that day. Rising rows come from the same seed but adapt to your stack (a new row never makes a ready match), so they differ once planters differ.
- One twist per day, on a 5-day cycle:

  | Twist | What changes |
  |---|---|
  | Sunny Day | Plain rules |
  | Mole Day | A row rises every 6 s instead of 7 |
  | Lazy Mole Day | A row rises every 9 s instead of 7 |
  | Acorn Season | Each throw has one extra acorn |
  | Messy Shed | You start with 4 rows instead of 3 |

- A small optional goal each day ("Make a 4-chain", "Make two 3+ chains", and so on). It gives no reward. It's there so a loss still has something to aim at.
- 3 ranked runs per day. Offline practice is unlimited and records nothing.
- Every day opens with **Bramble the fox** holding the Golden Carrot. Bramble is a bot run, so the first player always has someone to beat.
- Golden Carrot changes go into the Carrot Log, shown with the day's top 10 on the result card.
- A stickied Garden Gossip comment sits on each game post. The app replies there when the Golden Carrot changes hands (the first 5 changes of a day, then at most one an hour), when the day's run count reaches 5, 10, 25, 50, 100, 250, 500 or 1000, and when the day closes (Top Hopper, top 3, run count). The close job runs at 02:05 UTC. If the comment could not be made when the post went up, the next announcement creates it. The new day's Garden Gossip comment, posted at 00:05 UTC, can carry a recap of the day before, marked as not final.
- After a run, **Post to comments** posts a one-line result under Garden Gossip as a reply from your account. It only posts when you press it. The server writes the line from what it recorded for that run (score, day and how it went against the rival), not from the client.
- The Hall of Hoppers keeps each finished day's Top Hopper permanently. The result card shows the latest 14.
- Today's Top Hopper gets the flair "Top Hopper". It moves when the Golden Carrot does, comes off when a new day starts with Bramble holding it, and a late run on yesterday's board never moves it. The app only removes a flair it set and that still reads "Top Hopper".
- Streaks count consecutive UTC days, with garden ranks at 3 (Sprout), 7 (Gardener) and 14 (Harvest Keeper) days. Your best streak is kept.
- Players who haven't joined the subreddit see a join button on the result card.

## Fairness and what the server checks

The engine in `src/shared/engine` is deterministic, so the same rules and seed give the same planter on any device. Scoring uses integer math only, which keeps floating-point drift from creeping in between phones.

A ghost is stored as a short list of events (time, chain length and score after each chain) rather than a recording of taps, and every client turns that list into acorn throws using the same rules.

When a run comes in, the server checks the rules version, timestamps and scores that only go up, minimum spacing between events, and a per-event cap on chain length and score. It also checks that the final score matches the last event and that the run isn't stale. Each run can be submitted once, and a play counts as soon as the run starts, so quitting halfway doesn't buy you a free retry.

The server doesn't replay inputs, though. These checks catch impossible timelines, and a full server-side re-simulation is still on my list.

## Tech

- **Devvit Web**: inline splash (`splash.html`) and an expanded game view (`game.html`).
- **Three.js** for the 3D garden (`src/client/gardenview.ts`, `src/client/garden/`), loaded by dynamic import. All art is drawn in code. Sound is synthesized with Web Audio. `src/rabbit/run.ts` is the input layer over the engine. `view2d.ts` (Phaser) and `three/` are older views, kept in the repo but not loaded.
- **WebGL required.** `game.ts` probes for it and shows a "This game needs WebGL" card otherwise.
- **Hono** routes in `src/server`: `/api/splash`, `/api/today`, `/api/run/start`, `/api/run/submit`, `/api/log`, `/api/share`, `/api/subscribe`. Internal endpoints: menu (create post, create today's post, run self-test), triggers (app install and upgrade), and scheduler (`daily-post` at 00:05 UTC, `day-close` at 02:05 UTC).
- **Redis** keys:
  - `day:{date}:throne`, `:house`, `:lb`, `:plays`, `:log`, `:total`, `:thread`, `:post`, `:closed`
  - `day:{date}:dethrone`, `:dethrone:slot` (reply throttle), `:milestones` (milestone replies, once each)
  - `run:{id}` (24 h expiry), `start:{user}:{nonce}` (start idempotency), `post:{id}:thread`, `thread:{commentId}:url`
  - `user:{name}:streak`, `user:{name}:sub`, `user:{name}:avatar`
  - `hall` (Hall of Hoppers, one entry per day, no expiry)
  - `flair:champion`
- **TypeScript** everywhere. `src/shared` runs on both client and server, so if you want to change the balance, `src/shared/engine/rules.ts` is the place to start.

## Development

You need Node 24+ and a Reddit developer account.

```sh
npm install
npm run login          # one-time devvit login
npm run dev            # devvit playtest on the dev subreddit
npm run build          # vite build
npm run test:types     # tsc --build
npm run test:unit      # node test runner on src/**/*.test.ts (177 unit tests)
npx devvit upload      # upload a new app version
```

On the dev subreddit, a moderator can run **Run self-test** from the subreddit menu. It runs 14 server checks (Redis, compare-and-set, the Garden Gossip comment, validation, the Hall of Hoppers, flair) and logs one `[SELFTEST]` line per check.

The playtest subreddit is set in `devvit.json` under `dev.subreddit`.

## Credits

Made by u/Equivalent_Paint5450. Art and sound are generated in code, and there are no third-party game assets.

Font: [Fredoka](https://fonts.google.com/specimen/Fredoka), the only bundled font (three weights, via `@fontsource/fredoka`), SIL Open Font License 1.1. The three Fredoka woff2 files used by the promo HTML are copied into `docs/promo/fonts/` under the same license.

## License

BSD-3-Clause. See `LICENSE`.
