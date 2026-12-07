# Devvit developer feedback (draft)

Written while building Throne of Chains, a daily Devvit Web game.

## 1. Redis `exec()` throws on a WATCH conflict
- **Problem:** I expected `exec()` to return null when a watched key changed. It throws `Error: 2 UNKNOWN: redis: transaction failed`. Docs and typings don't say so.
- **Repro:** `watch(key)`, change the key from a second request, then `multi()` and `exec()`.
- **Impact:** My throne compare-and-set loop would have treated a lost race as a crash. I now handle null, an empty reply and a throw (`src/server/routes/api.ts`).
- **Fix:** Document the thrown error, or return null, and type it.

## 2. No way to smoke-test the webview from CI
- **Problem:** reddit.com blocks headless browsers, and a browser extension was also blocked on reddit.com. Only a human on a phone can see the in-app webview.
- **Repro:** Open a post URL with a headless browser.
- **Impact:** I could only test the game locally, outside Reddit. Mobile checks waited on me.
- **Fix:** A playtest or screenshot API (or a test token) for the installed app on a dev subreddit.

## 3. `upload` and `install` with stdin closed
- **Problem:** `npx devvit upload` and `npx devvit install <sub>` ran fine non-interactively for me, but I found no docs saying this is supported (unverified: I did not re-test with stdin closed while writing this).
- **Repro:** Run both from a script.
- **Impact:** I wasn't sure it was safe to put in automation.
- **Fix:** Document non-interactive use and its exit codes.

## 4. Cron timezone
- **Problem:** My notes say the scheduler docs don't state the timezone. I assumed UTC. I haven't confirmed it on a device (unverified).
- **Repro:** Set `"cron": "5 0 * * *"` and compare the run time.
- **Impact:** My daily post and day-close times depend on it.
- **Fix:** State the timezone in the scheduler docs.

## 5. No local simulator for flair, sticky comments or `runAs: USER`
- **Problem:** These only work on a real subreddit. Before approval, `runAs: USER` may post from the app account (unverified).
- **Repro:** Try each from `devvit playtest`-style local runs.
- **Impact:** I wrote a server self-test (`src/server/core/selftest.ts`) that runs on upgrade and from a mod menu. It checks post, sticky comment, flair and Redis CAS (10/10).
- **Fix:** A local or sandbox mode that simulates these calls.

## 6. CSP is same-origin only
- **Problem:** External fonts, CDNs and inline scripts fail.
- **Repro:** Load a Google Font in the webview.
- **Impact:** I bundled Cinzel and Alegreya (OFL) (76554ed).
- **Fix:** Put this in the Devvit Web quick start.

## 7. Logged-out users
- **Problem:** `/today` can return no username, but the Play button looked usable and `/run/start` returned 401. I only found `showLoginPrompt` after a review pointed to the logged-out guide.
- **Repro:** Open the post while logged out.
- **Impact:** Dead end for a visitor, such as a judge.
- **Fix:** Surface logged-out handling in templates, with a sample sign-in button.
