# Throne of Chains

A daily castle-siege chain puzzle that runs inside a Reddit post. The champion's ghost hurls boulders at you, and your run becomes the next challenger's boss. Every day, everyone gets the same 45-second board. You tap columns to drop crests, line up three or more to pop them, and let the falling pieces set off chains. You are racing the day's champion: a recorded ghost of whoever holds the throne. When the ghost chains, boulders fly over and pile up on your board. Your own pops smash them before they land. Finish with a higher score and you take the throne, and your run becomes the next challenger's ghost.

Built for Reddit's Game of the Day Hackathon on Devvit Web.

## How to play

1. Open the post and tap **Siege the Throne**.
2. Tap a column to drop the next crest into it. There is no rotation. The next two crests are shown.
3. Three or more matching crests that touch (up and down, left and right) pop. Pieces above fall, and if that makes a new match, it chains.
4. Pop again within 2 seconds of the last pop to build a speed combo (up to 4 stacks).
5. A new row rises from the bottom every 7 seconds. If the board overflows, you are knocked out and lose.
6. When the champion makes a chain of 2 or more, boulders appear in a queue above your board with a 3-second countdown. Pops you make after they appear destroy queued boulders, one per crest popped. Boulders still queued when the countdown ends drop onto your board.
7. After 45 seconds, the higher score wins. A tie goes to the champion.

Crests differ in both color and shape, so color is not required to tell them apart.

## Daily structure

- **One post per day.** A scheduled job creates the new daily post at 00:05 UTC. A moderator can also create it from the subreddit menu ("Create today's post").
- **Same board for everyone.** The day's seed fixes the opening board and the rising rows.
- **Daily twist.** The rules change slightly each day, cycling through five twists:

  | Twist | Change |
  |---|---|
  | Classic Siege | The standard assault |
  | Rush | A row rises every 6 seconds |
  | Calm Banners | Three crest types instead of four |
  | Heavy Boulders | Every volley hurls one extra boulder |
  | Deep Start | The board starts with four rows instead of three |

- **3 sieges per day.** Offline practice (local preview, nothing recorded) is unlimited.
- **The house champion.** Each day starts with a bot-played ghost on the throne, so there is always someone to fight.
- **Throne log.** Each change of throne is recorded and shown, with today's top 10, on the result card.
- **Siege Log thread.** The app posts a stickied comment on game posts. After a run, the **Share to the Siege Log** button posts a one-line result as a reply from your account, only when you press it.
- **Champion flair.** The current champion gets a crown flair in the subreddit, and it moves when the throne changes hands.
- **Streaks.** Playing on consecutive UTC days builds a streak. Your best streak is kept.
- **Subscribe.** The result card has a join button for players who have not subscribed.

Day #1 was 2026-12-07.

## Fairness

- The game engine (`src/shared/engine`) is deterministic. Given the day's rules and seed, it produces the same board on every device. Scoring uses integer math only.
- The champion's ghost is stored as a short timeline of events (time, chain length, score), not as inputs. Attacks are computed from that timeline by the same rules on every client.
- The server checks each submitted run before accepting it: rules version matches, event times and scores never go backwards, chain length and score gain per event stay within what the rules allow, the final score matches the last event, and the run is no older than the allowed window. A run can be submitted once.
- Plays are counted when a run starts, so abandoning a run does not give a free retry.
- The server does not replay inputs. It checks plausibility, not a full re-simulation.

## Tech overview

- **Devvit Web** app with an inline splash post (`splash.html`) and an expanded game view (`game.html`).
- **Phaser 4** renders the game. Art is drawn in code, and sound is generated in the browser.
- **Hono** server routes under `src/server`: `/api/splash`, `/api/today`, `/api/run/start`, `/api/run/submit`, `/api/log`, `/api/share`, `/api/subscribe`, plus internal menu and scheduler endpoints.
- **Redis** (Devvit) stores state under these keys:
  - `day:{date}:throne`, `:house`, `:lb`, `:plays`, `:log`, `:total`, `:thread`
  - `run:{id}` (expires after 24 hours)
  - `post:{id}:thread`
  - `user:{name}:streak`, `user:{name}:sub`
  - `flair:champion`
- **TypeScript** throughout. Shared code in `src/shared` runs on both client and server. Tunable rules live in `src/shared/engine/rules.ts`.

## Development

Requires Node 24 or newer and a Reddit developer account.

```sh
npm install
npm run login          # one-time devvit login
npm run dev            # devvit playtest on the dev subreddit
npm run build          # vite build
npm run test:types     # tsc --build
npm run test:unit      # node test runner on src/**/*.test.ts
npx devvit upload      # upload a new app version
```

The playtest subreddit is set in `devvit.json` (`dev.subreddit`).

## Credits

By u/Equivalent_Paint5450. All art and sound are generated in code. No third-party game assets are used.
- Fonts: [Cinzel](https://fonts.google.com/specimen/Cinzel) and [Alegreya](https://fonts.google.com/specimen/Alegreya), bundled via `@fontsource`, licensed under the SIL Open Font License 1.1.

## License

BSD-3-Clause. See `LICENSE`.
