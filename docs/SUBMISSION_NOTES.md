# Submission notes (not for the page)

## Private author checklist (not for the page)

Verification status behind the public text:

- Verified by the server self-test on r/throne_of_chains_dev (10/10): post creation, stickied comment, champion flair, Redis compare-and-set.
- NOT verified on a device: sharing as the user (`runAs: USER`; before approval it may post from the app account) and the subscribe button. The public text describes both as features, so test them on a phone before submitting.
- NOT verified: daily cron timezone.
- The 57% / 39% win rates and the early 0-15% come from simulation (tools/house-bot-eval.ts), not from real players.
- [x] Old Garran rename shipped (e905ba1).

## Judging criteria mapping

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
  - No leftover template scenes or assets in the build. Check: Boot, Game, GameOver, MainMenu, Preloader scenes and `public/snoo.png` are template leftovers (STATUS.md); the user deletes them.
- [ ] **Reddit-y**
  - Stickied Siege Log thread with dethrone replies, daily recap and finale, share as the user, champion flair, streaks, subscribe button, throne log.
  - Community goal: everyone fights for one throne per day.
  - Avoid claiming Reddit themes beyond that. The theme is a castle, not karma or Snoo.
- [ ] **Daily content**
  - New seed and twist every day, five-day twist cycle, three sieges per day.
  - Scheduled daily post at 00:05 UTC. Cron timezone is not yet confirmed on a device.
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
