# Round 3 — Claude correctness review

Reviewer: Claude subagent (correctness perspective). Saved by the executor because the reviewer
could not write files. Every finding below was re-verified against the code by the main session.

| # | Sev | Finding | Location |
|---|-----|---------|----------|
| 1 | HIGH | Submit is not idempotent: `submitted` is set via `hSetNX` *before* the leaderboard / throne / score writes. If a later step throws (500), the client's retry gets 409 and shows "recorded" although the throne contest, leaderboard entry or score may never have happened. | `src/server/routes/api.ts` (`/run/submit`, ~l.436) |
| 2 | MED | Client `fetch` has no timeout; a hung request never reaches the Retry path. | `src/client/data.ts` (`call`, ~l.75) |
| 3 | MED | Dethrone replies go to the *current post's* Siege Log, but the throttle and the day-close finale are per day. Replies should prefer the day thread (`keys.dayThread`) so the daily Siege Log tells one consistent story. | `api.ts` `announceDethrone` |
| 4 | LOW | Day-close cron uses `dayIndexOf(Date.now())`; a late run (after 00:00 UTC) would close the wrong (new) day. Use `Date.now() - 30 min`. | `src/server/routes/scheduler.ts:22` |
| 5 | LOW | Dethrone hourly throttle reads `last` then writes it — two concurrent dethrones can both post. Claim the hourly slot atomically (SET NX + 1h expiry). | `api.ts` `announceDethrone` |
| 6 | LOW | On install in the dev sub, the install trigger creates an evergreen post and `ensureDemoPost` creates a second one. Reuse the post just created. | `src/server/routes/triggers.ts` |
| 7 | LOW | `/today` calls `reddit.getCommentById` for the thread permalink on every load when the thread belongs to the daily post. Cache the URL in Redis alongside the thread id. | `api.ts` `threadUrlFor` |
| 8 | LOW | `/splash` reports `latest` (last dethrone) even when no human holds the throne (e.g. stale log). Only report it when a human throne is set. | `api.ts` `/splash` |
| 9 | NOTE | RULES r2 bump invalidates stored Day-1 timelines. Already deployed before any real players, so Day 1 state was effectively reset at the r2 deploy — document it. | `docs/STATUS.md` |

## Suggested fix for #1
Store the final response JSON on the run (`done`) after all writes; a repeat submit with `done`
returns it (200). Make every step safe to re-run (leaderboard best-score is idempotent; remember the
throne CAS outcome on the run so a retry does not re-contest; guard flair / dethrone reply / total
counter with per-run once-flags), and clear `submitted` when the request fails so the retry re-runs.
