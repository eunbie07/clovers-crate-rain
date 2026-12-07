# Daily and Competitive Arcade-Puzzle Benchmarks: Return Loops, Rivals, Result Screens

Research date: 2026-12-07. Legend: **[Fact]** = sourced, verifiable statement. **[Dev opinion]** = a developer's stated design belief (sourced, but a belief, not a measurement). **[Community]** = player-run wiki, forum or guide (lower confidence). **[Inference]** = my reasoning, not from a source.

Source caveat: ~17 searches/fetches. Strong primary sources exist for Wordle (Wardle interviews), Duolingo (its own engineering blog), Super Meat Boy (McMillen postmortem), Clash Royale (Supercell talk and blog), and pay-to-win fairness (CHI PLAY 2022 paper). Trackmania ghost UI, Tetris 99 speed thresholds and Puyo margin time rest on community wikis and plugin docs. I found **nothing citable** for Netflix Games or Apple Arcade daily modes, Balatro official dailies (there aren't any, see below), or measured retention for Reddit-native games.

---

## Benchmark-by-benchmark: return loop, "one more try", first 30 s, result screen, losing, meta-progression

### Takeaway
The strongest daily games use **one shared puzzle per day** as the social object, a **spoiler-free share artifact**, and **soft or cosmetic progression**. The strongest "one more try" games use **instant restart plus a visible rival or past self**.

### Cited Findings
**Wordle / NYT Games**
- [Fact] Limiting play to one game per day was the breakthrough. Wardle said it created scarcity and was partly inspired by NYT Spelling Bee, which "leaves people wanting more". — [Time interview](https://time.com/6143715/wordle-sale-josh-wardle-interview); [Wikipedia: Wordle](https://en.wikipedia.org/wiki/Wordle)
- [Dev opinion] Wardle said a random word per player would not have spread the same way: "it's one puzzle, and everybody is solving it." — [TechCrunch](https://techcrunch.com/?p=2256733)
- [Dev opinion] Wardle avoided ads and data collection on purpose, and distrusts "mobile apps that demand your attention and send you push notifications". — [Kotaku](https://kotaku.com/wordle-creator-doesnt-want-his-popular-game-to-take-ove-1848316642); [GamesRadar](https://www.gamesradar.com/wordle-creator-wants-the-viral-guessing-game-to-stay-simple-and-ad-free)
- [Fact] The emoji share grid was invented by players: a New Zealand early adopter typed grids by hand, and Wardle then built a copy button (Dec 2021). Popularity rose after that. — [Know Your Meme summary of Wardle](https://knowyourmeme.com/memes/subcultures/wordle); [Wikipedia](https://wikipedia.com/wiki/Wordle)
- [Fact] The share format is puzzle number + guesses/6 + a colour grid (e.g. "Wordle 187 4/6"). It shows the shape of the solve without revealing the answer. — [Bustle](https://www.bustle.com/life/wordle-viral-game-green-gray-square-emoji-meme); [NationalWorld](https://www.nationalworld.com/culture/gaming/wordle-what-is-online-word-game-thats-gone-viral-on-twitter-how-to-play-it-and-what-green-block-emojis-mean-3505367)
- [Fact] NYT bought Wordle in Jan 2022 for a "low seven-figure sum". — [Wikipedia](https://wikipedia.com/wiki/Wordle)
- [Fact] Connections editor Wyna Liu builds a week of boards at a time and tests them with Wordle editor Tracy Bennett for how players may approach them. Purple is "the wordplay category", meaning colour encodes difficulty. — [Wikipedia: Wyna Liu](https://en.wikipedia.org/wiki/Wyna_Liu); [Eddy blog quoting The Atlantic](https://mleddy.blogspot.com/2024/11/an-interview-with-wyna-liu.html); [NYU ITP](https://tisch.nyu.edu/itp/news/fall-2024/connecting-with-the-editor-of-connections--wyna-liu--14)

**Tetris 99 / Puyo Puyo Tetris**
- [Fact] Tetris 99 targeting has four modes: Random, KOs, Badges, Attackers. Attackers sends your garbage at everyone targeting you. KO'ing a player takes their badges. Badges add an attack bonus of +25/50/75/100%. — [Siliconera](https://www.siliconera.com/always-remember-to-choose-your-targets-in-tetris-99/); [HyperX blog](https://blog.hyperx.com/article/7119/how-badges-work-in-tetris-99)
- [Fact, community-sourced thresholds] Speed and music step up at the top 50 and again at the top 10, when pieces fall "almost instantly" and garbage arrives more often. Nintendo does not publish exact values. — [Digital Trends](https://qa2.www.digitaltrends.com/?p=2293916); [Shacknews](https://shacknews.com/article/109926/tetris-99-5-tips-for-beginners-and-casual-players?amphtml=1); [Hard Drop wiki](https://harddrop.com/wiki/Tetris_99); [Nintendo Life review](https://www.nintendolife.com/reviews/switch-eshop/tetris_99)
- [Fact, community wiki] Puyo "margin time": after a set time (96 s in the Tsu/Versus rules) the target-point divisor shrinks, so each chain sends more garbage. At the extreme, a 1-chain sends 40+ garbage. Skill Battle adds its own margin after 2.5 min, applying even to Tetris-only matches. — [Puyo Nexus: Margin time](https://puyonexus.com/wiki/Margin_time); [Puyo Nexus: Skill Battle](https://www.puyonexus.com/wiki/Skill_Battle)

**Balatro "daily seeds"**
- [Fact] Balatro has **no official daily challenge**. Players start a "Seeded Run" from the new-run menu. Seeded runs give no achievements or unlocks. Daily seeds exist only as community tools, e.g. a GitHub gist that generates a daily seed. — [Destructoid](https://www.destructoid.com/best-balatro-seeds/); [community gist](https://gist.github.com/tfausak/d80ddd18c51d9be857b3c56da0c70fe8)
- [Inference] Seeded runs are isolated from progression so they can't be farmed for unlocks. That keeps a shared seed a pure skill comparison, which fits a cosmetic-only reward model.

**Trackmania**
- [Fact] Track of the Day (TOTD) is a daily community map curated by Nadeo, released at 19:00 CE(S)T, with a fresh 24-hour leaderboard. Full TOTD access needs a paid subscription. — [doc.trackmania.com: What is TOTD](https://doc.trackmania.com/play/what-is-totd/)
- [Fact] Medals are Bronze, Silver, Gold and Author. Author time is the creator's validation time. Nadeo refused to change a TOTD author time after records had been set, because it "would mean erase everything", which protects leaderboard integrity. — [GGRecon](https://ggrecon.com/guides/trackmania-author-medals); [devtrackers.gg Nadeo reply](https://devtrackers.gg/trackmania/p/3cc94621-changing-midori-author-time-totd-23-07-2022)
- [Fact] The base game shows your time and your difference to your PB at each checkpoint. Community Openplanet plugins add per-segment deltas: blue when ahead, red when behind, grey when tied. — [Openplanet Split Times](https://openplanet.dev/plugin/splittimes); [Split Deltas](https://openplanet.dev/plugin/splitdeltas); [Best Checkpoints](https://openplanet.dev/plugin/bestcheckpoints)

**Super Meat Boy**
- [Fact] When you clear a level, the game replays all of your past attempts at once (McMillen: "past 40-plus attempts"). Tommy Refenes implemented it. — [Game Developer: McMillen "Why so hard?"](https://www.gamedeveloper.com/game-platforms/-i-super-meat-boy-i-s-mcmillen-explains-why-so-hard-)
- [Dev opinion] McMillen: "even death became something to enjoy when you knew that upon completing the level you would be rewarded with an epic showing of all your past deaths." — [Game Developer postmortem](https://gamedeveloper.com/audio/postmortem-team-meat-s-i-super-meat-boy-i-)

**GeoGuessr**
- [Fact] There is a free daily challenge, with paid unlimited play. A patch added the ability to view **previous days' leaderboards** and refreshed the daily UI. — [PCWorld](https://www.pcworld.com/article/3086380/challenge-your-obscure-geography-skills-with-this-free-online-game.html); [GeoGuessr changelog](https://geoguessr.canny.io/changelog/patch-notes-21st-of-march)

**Duolingo streak and leagues**
- [Fact] Learners who reach a 7-day streak are 2.4x more likely to come back the next day. — [Duolingo blog: Improving the streak](https://blog.duolingo.com/improving-the-streak)
- [Fact] In an A/B test, separating the streak from the daily goal (so one lesson keeps the streak alive) gave D14 retention +3.3%, daily active learners +1%, and daily learners on a streak +10.5% in 20 days. New learners on a streak rose 19%, and learners on a 7+ day streak rose over 40%. Trade-off: fewer learners hit their daily goals. — [Duolingo blog](https://blog.duolingo.com/improving-the-streak)
- [Fact] The Streak Wager test raised D7 retention by +14%, with statistically significant gains at D1, D7 and D14. — [Lenny's Newsletter / Duolingo growth](https://www.lennysnewsletter.com/p/duolingo-streaks); [Taplytics summary](https://taplytics.com/blog/how-duolingo-ran-an-experiment-on-their-streaks-feature)
- [Fact] Leagues came out of the experiment program (e.g. adding five new leagues to the leaderboard). I found no league-specific retention figure. — [Duolingo blog: one experiment at a time](https://blog.duolingo.com/improving-duolingo-one-experiment-at-a-time)

**Clash Royale chests**
- [Fact] The March 31, 2025 update removed chest timers, chest queues, chest keys and the Season Shop, and made battle rewards instant. — [Supercell: Chest key changes](https://supercell.com/en/games/clashroyale/blog/news/chest-key-changes); [RoyaleAPI](https://royaleapi.com/blog/rip-chests-2025-q1-update); [EGW](https://egw.news/gaming/news/26988/clash-royale-march-2025-update-brings-major-change-zXrplBuv1)
- [Fact] Players review-bombed and staged a Reddit-led boycott. Community claims of "~50% slower progression" are unverified. — [EGW boycott](https://egw.news/gaming/news/27322/clash-royale-faces-global-boycott-as-players-prote-HO51_UNPv); [PocketGamer.biz](https://www.pocketgamer.biz/clash-royale-faces-backlash-following-latest-update)
- [Dev opinion + internal metric claim] At Gamescom Dev, design lead James Back said removing the Season Shop helped because it "was only really benefitting like a small core of players". He said April engagement went up. Community manager Russell said "broken trust ... carried with us through every update". Added **power** progression (new card levels, Heroes) was disliked, and Supercell promised no more card levels. Note: the fetch tool read the page date as Aug 24, 2026; confirm before citing. — [mobilegamer.biz](https://mobilegamer.biz/how-did-we-misjudge-this-so-badly-what-supercell-learned-from-its-fierce-clash-royale-community/); [PocketGamer.biz](https://pocketgamer.biz/we-killed-clash-royale-what-supercell-learned-from-failed-updates/)

**Reddit-native games (Devvit)**
- [Fact] Reddit's 2026 "Game of the Day" hackathon entries converge on one shared puzzle per UTC day, per-account streaks, a Redis daily leaderboard, and a countdown to the next puzzle. Examples include Lumen, Daily Detour and SwitchYard. Rule Court feeds yesterday's top comment into today's rule. These READMEs describe features only, not measured retention. — [Lumen](https://github.com/ray3242/lumen-daily); [Daily Detour](https://github.com/Fadia20/daily-detour-reddit-game); [SwitchYard](https://github.com/cocvn157/switchyard-devvit); [Rule Court](https://github.com/Ryugi62/reddit-rule-court)
- [Fact] A Rule Court README awards table credits an entry (Reddictionary) under a retention-mechanics category, so judges reward retention design explicitly. — [Rule Court README](https://github.com/Ryugi62/reddit-rule-court)
- [Community opinion] A developer guide calls the countdown the "come back tomorrow" hook. — [DEV Community guide](https://dev.to/seolith/building-games-on-reddit-the-complete-guide-for-would-be-developers-1g4l)
- [Inference] Because so many entries share the daily-puzzle + streak + leaderboard baseline, it no longer sets an entry apart. What can set one apart: a **community-generated rival** (Rule Court's comment-to-rule, Throne of Chains' champion-ghost) and **comment-thread-native results**.

### Inferences
- [Inference] Return loop = **scarcity** (Wordle 1/day; ToC 3/day) + a **shared object** everyone talks about + a **visible cost of missing a day** (the streak). One-more-try = **zero-friction restart** + a **specific, beatable number** (PB delta, ghost margin).
- [Inference] Loss is handled best when it's reframed as content, as in Super Meat Boy's death montage, or shrunk to "you were 0.12 s / 40 pts away", as in Trackmania's PB delta.

### Gaps
- Netflix Games and Apple Arcade daily modes: no citable source found.
- Strands share format and Connections/Strands difficulty calibration: no primary source found.
- **Uncited product observations (from general knowledge, verify before quoting):** Wordle's first 30 s is three example rows in the help modal and then play; Connections shares coloured rows in solve order, so mistakes are visible; Duolingo leagues use weekly cohorts of about 30 with promote/demote zones; Super Meat Boy respawns almost instantly; Trackmania has a single-key respawn and shows ghost cars of your PB and medal ghosts. None of these were confirmed by a fetched source in this session.

---

## Ghosts and rivals: how async games make the rival feel present

### Takeaway
Rival presence comes from **continuous, granular comparison**, such as per-checkpoint deltas coloured ahead/behind, and **visible rival actions**, such as a ghost car or another player attacking you. An end-of-run total alone does little. Tetris 99 shows that even async-feeling opponents feel present when their **actions hit your board**.

### Cited Findings
- [Fact] Trackmania shows your time difference to your PB at every checkpoint, so the comparison runs throughout the race. Popular community plugins add blue (ahead) / red (behind) per-segment deltas, which suggests players want finer granularity than the base UI gives. — [Openplanet Split Times](https://openplanet.dev/plugin/splittimes); [Split Deltas](https://openplanet.dev/plugin/splitdeltas)
- [Fact] Best Checkpoints shows a "theoretical best" and an estimated finish time, i.e. a projected margin during the run. — [Openplanet Best Checkpoints](https://openplanet.dev/plugin/bestcheckpoints)
- [Fact] In Tetris 99, other players appear as mini-boards, and targeting lines plus incoming garbage make rivals felt through their effects on you. The "Attackers" mode turns that into a counter-attack choice. — [Siliconera](https://www.siliconera.com/always-remember-to-choose-your-targets-in-tetris-99/)
- [Fact] Super Meat Boy's simultaneous replay makes **your own past attempts** the rival crowd. — [Game Developer](https://www.gamedeveloper.com/game-platforms/-i-super-meat-boy-i-s-mcmillen-explains-why-so-hard-)
- [Fact] Trackmania's author medal turns **the creator** into a named rival with a fixed target time. — [GGRecon](https://ggrecon.com/guides/trackmania-author-medals)

### Inferences
- [Inference] For a ghost in a chain-puzzle, the equivalents of a "ghost car" are: (a) a live score bar showing who leads, (b) the ghost's chains **arriving as attacks with the ghost's name on them**, and (c) checkpoint deltas at fixed times (e.g. 15 s / 30 s / 45 s) against the champion's score at that same second.
- [Inference] Near-miss framing ("lost by 40 pts", "beat by 0.3 s") gives a precise, small, closeable gap, which is what drives a retry.

### Gaps
- No HCI paper found that measures ghost visibility against retention. The near-miss effect evidence is mostly from gambling research (not fetched this session).

---

## Fair daily seeds: keeping it fair and fresh

### Takeaway
Fairness = **everyone gets the identical seed, and records are never rewritten after people play**. Freshness = **curated variety with a predictable shape**: a difficulty curve across the week, colour-coded difficulty, and daily twists.

### Cited Findings
- [Fact] The NYT crossword gets harder through the week, from Monday (easiest) to Saturday (hardest). Sunday is a large midweek-level puzzle. Will Shortz deliberately made the slope steeper when he took over. — [Wikipedia: NYT crossword](https://www.wikipedia.org/wiki/New_York_Times_crossword); [CBC: Shortz](https://www.cbc.ca/radio/thecurrent/crosswords-evolving-all-ages-will-shortz-1.6905952?cmp=rss)
- [Fact] Puzzazz's solve data shows Thursday varies most in difficulty, because it's the trick day. — [Puzzazz difficulty index](https://www.puzzazz.com/puzzle-difficulty-index)
- [Fact] Connections colour-codes difficulty inside each puzzle, from yellow to purple (wordplay). Boards are made a week at a time and play-tested by a second editor. — [Wyna Liu](https://en.wikipedia.org/wiki/Wyna_Liu); [Atlantic via blog](https://mleddy.blogspot.com/2024/11/an-interview-with-wyna-liu.html)
- [Fact] Trackmania TOTD gives every player one curated map and a 24-hour leaderboard. Nadeo won't change an author time after records exist. — [doc.trackmania.com](https://doc.trackmania.com/play/what-is-totd/); [devtrackers](https://devtrackers.gg/trackmania/p/3cc94621-changing-midori-author-time-totd-23-07-2022)
- [Fact] Balatro seeded runs grant no unlocks, so a shared seed can't be farmed. — [Destructoid](https://www.destructoid.com/best-balatro-seeds/)
- [Fact] GeoGuessr archives previous days' leaderboards, which makes past days still visible and accountable. — [GeoGuessr changelog](https://geoguessr.canny.io/changelog/patch-notes-21st-of-march)
- [Dev opinion] Wardle's point that everyone solves *one* puzzle is the foundation of fairness and of the conversation around it. — [TechCrunch](https://techcrunch.com/?p=2256733)

### Inferences
- [Inference] Rotating modifiers should be **announced before play**, so a twist reads as the day's theme rather than bad luck. They should also be **scheduled**, e.g. a calm twist early in the week and a harsh one later, NYT-style.
- [Inference] With a ghost rival, fairness has a second axis: every challenger on a given day should face the **same** ghost (yesterday's champion), or the comparison has to say which ghost they faced.

### Gaps
- No public NYT data on how the weekly curve affects retention. Puzzazz is the only data-backed source.

---

## Rewards: cosmetic-only vs power in competitive daily modes

### Takeaway
I found no direct experiment pitting cosmetic rewards against power rewards on daily retention. What the evidence shows: (1) players see **purchasable or loyalty-gated competitive edges as unfair**; (2) Supercell's own talk describes **added power progression** as a trust-destroying mistake; (3) the most-studied daily retention lever, Duolingo's streak, is **status/loss-aversion**, not power.

### Cited Findings
- [Fact] Freeman, Wu, Nower & Wohn (CHI PLAY 2022, PACM HCI) analysed 2,685 Reddit posts across five competitive game subreddits. Players separate purchases that **speed up progression** from those that give a **competitive edge**, and see the latter as "pay to cheat", i.e. unfair. Monetised rivalries exploit competitiveness. This is a qualitative perception study, **not** a retention study. — [ACM DL](https://dl.acm.org/doi/pdf/10.1145/3549510); [author PDF](https://yvettewohn.com/wp-content/uploads/2022/12/2022_chiplay.pdf)
- [Fact, secondary] A review cites Harviainen et al. (2018): aggressive monetisation interrupts play, lowers perceived fairness and leads to attrition. I did not verify the original. — [ResearchGate review](https://www.researchgate.net/publication/391927649_In-App_Purchase_Behaviour_and_Game_Design_in_Mobile_Gaming_A_Review_of_Monetisation_and_Player_Experience)
- [Rejected] A widely repeated "P2W = 20% lower retention" figure traces to a low-credibility Scribd paper with no traceable data. **Do not cite it.** — [Scribd](https://www.scribd.com/document/948667044/FINAL-COPY-IJCRT-269115-RESEARCH-PAPER-1)
- [Dev opinion] Clash Royale added power (card levels, Heroes) to keep high-level players. Players disliked it. Design lead Back said players "will base their assumptions on our track record", and Supercell promised no more card levels. — [mobilegamer.biz](https://mobilegamer.biz/how-did-we-misjudge-this-so-badly-what-supercell-learned-from-its-fierce-clash-royale-community/)
- [Fact] Duolingo's 7-day streak predicts next-day return at 2.4x, and Streak Wager raised D7 by 14%. Both are non-power rewards. — [Duolingo blog](https://blog.duolingo.com/improving-the-streak); [Lenny's](https://www.lennysnewsletter.com/p/duolingo-streaks)
- [Fact] Trackmania medals and Wordle's statistics/streak are pure status, with no gameplay power, and these are among the longest-lived daily loops. — [doc.trackmania.com](https://doc.trackmania.com/play/what-is-totd/); [Wikipedia: Wordle](https://en.wikipedia.org/wiki/Wordle)

### Inferences
- [Inference] For a 3-plays/day ghost duel, any power-for-loyalty (e.g. a streak holder getting a score multiplier) would make the champion ghost look **earned by loyalty rather than skill**, which is exactly the "pay to cheat" perception Freeman et al. found. It would also lower new-player win rates against the ghost. Cosmetic titles and flair are the safer fit.
- [Inference] Make streaks forgiving, as Duolingo did by decoupling the streak from the goal, so missing a day doesn't wipe out a newcomer's motivation.

### Gaps
- No controlled cosmetic-vs-power retention study found. Supercell's engagement claims are internal and unpublished.

---

## Result screens and share artifacts: what goes viral

### Takeaway
Viral shares are **spoiler-free, compact, numbered by day, and show the *shape* of a performance** (struggle or triumph) that friends can compare at a glance. Wordle's grid was invented by users and then formalised by the developer.

### Cited Findings
- [Fact] Wordle's share is day number + score + colour grid. It reveals the path, not the answer, and was user-invented before being built in. Wordle spread after the copy button arrived in Dec 2021. — [Know Your Meme](https://knowyourmeme.com/memes/subcultures/wordle); [Bustle](https://www.bustle.com/life/wordle-viral-game-green-gray-square-emoji-meme); [Wikipedia](https://wikipedia.com/wiki/Wordle)
- [Dev opinion] Everyone sharing results for the *same* puzzle is what made the grids comparable and social. — [TechCrunch](https://techcrunch.com/?p=2256733)
- [Fact] Super Meat Boy's death replay is a result screen built from failure, and McMillen credits it with making death enjoyable. — [Game Developer postmortem](https://gamedeveloper.com/audio/postmortem-team-meat-s-i-super-meat-boy-i-)
- [Fact] Trackmania's PB delta at each checkpoint, and community "theoretical best" tools, frame results as distance to your own best. — [Openplanet](https://openplanet.dev/plugin/bestcheckpoints)
- [Fact] A Connections board's colours encode difficulty, so a shared result also shows which tiers the player solved. — [Atlantic via blog](https://mleddy.blogspot.com/2024/11/an-interview-with-wyna-liu.html)

### Inferences
- [Inference] A share artifact for a 45 s score duel needs: `Day #N`, outcome glyph (took/held the throne), score vs ghost **delta**, a short emoji "timeline strip" of the run (e.g. 5 slots × 9 s showing lead/behind), best chain, and streak. It must contain no board state.
- [Inference] On Reddit the share target is the **comment thread** (ToC's Siege Log), not Twitter. Making the comment readable without opening the game is the Wordle equivalent.

### Gaps
- No quantitative study of share-artifact features vs virality found.

---

## Short-run arcs: building tension in 30–60 s

### Takeaway
Competitive falling-block games escalate **at fixed time or population thresholds**: speed, garbage rate, music and attack multipliers. That guarantees a climax even when both sides play safe.

### Cited Findings
- [Fact, community-sourced] In Tetris 99, music and drop speed rise at the top 50 and peak at the top 10, with more frequent garbage. Gravity, garbage-insertion delay and entry delay all tighten. — [Hard Drop wiki](https://harddrop.com/wiki/Tetris_99); [Digital Trends](https://qa2.www.digitaltrends.com/?p=2293916); [Shacknews](https://shacknews.com/article/109926/tetris-99-5-tips-for-beginners-and-casual-players?amphtml=1)
- [Fact, community wiki] Puyo margin time: after 96 s (Versus), attack output ramps up so stalemates can't last. Skill Battle adds margin at 2.5 min. — [Puyo Nexus](https://puyonexus.com/wiki/Margin_time)
- [Fact] Tetris 99 badges (+25–100% attack) are snowballing within a match: power gained during the match, which resets the next match. — [HyperX](https://blog.hyperx.com/article/7119/how-badges-work-in-tetris-99)
- [Fact] The Nintendo Life review describes panic being "amplified as you enter the final 50, and again with the final 10", which supports the felt effect of the thresholds. — [Nintendo Life](https://www.nintendolife.com/reviews/switch-eshop/tetris_99)

### Inferences
- [Inference] For 45 s: three acts (0–15 s learn/build, 15–35 s exchange, 35–45 s "margin" with a higher attack multiplier, faster music and a visible countdown). That gives a final-seconds swing where a trailing player can still overtake the ghost, which creates the near-miss that drives a retry.
- [Inference] Within-match power (like Tetris 99 badges) is fine under a cosmetic-only policy, because it resets every run and is equal for everyone.

### Gaps
- No official Nintendo or SEGA numbers. No academic study on tension curves in sub-60 s runs was found.

---

## Concrete patterns to steal for Throne of Chains

Context checked in repo: ToC already has daily twists (`src/shared/twists.ts`: Classic, Sappers/rush, Three Banners, Heavy, Rubble Morning), a live "YOU LEAD / X LEADS" bar and score diff (`src/client/scenes/Play.ts`), an INCOMING band showing the ghost chain behind each volley, share text and a Siege Log comment, streaks, champion flair (`src/shared/social.ts`), and a daily goal (`src/shared/goal.ts`). The patterns below build on or sharpen these.

| # | Pattern (source) | What to do in ToC | Effort | Type |
|---|---|---|---|---|
| 1 | **Checkpoint splits vs rival** (Trackmania PB delta) | At 15 s / 30 s / 45 s, flash "+120 vs Champion" in blue or red, using the ghost timeline's score at that same tick. | S | Client display-only (ghost timeline is already on the client) |
| 2 | **Near-miss result headline** (Trackmania PB delta) | Lead the result card with the margin: "Lost by 40, closest today: 12" / "Took the throne by 310". Add "best of your 3 plays" delta. | S | Client display-only (closest-today needs a small server stat; see #9) |
| 3 | **Named rival actions** (Tetris 99 targeting, Trackmania ghost car) | Tag each incoming volley with the champion's name and chain length ("u/X's 4-chain!"), plus a small ghost-board mini-view or pulse when the ghost chains. | S–M | Client display-only |
| 4 | **Spoiler-free emoji share with day number** (Wordle) | `Throne of Chains #N 👑 Took it` + 5-cell lead strip (🟦 ahead / 🟥 behind per 9 s) + `2,123 vs 1,980 (+143)` + `🔥 streak 4`. No board. Post it to the Siege Log comment. | S | Client display-only (text generation in `social.ts`) |
| 5 | **Final-seconds margin** (Puyo margin time, Tetris 99 top-10) | Last 10 s: attack multiplier x1.5, faster music, red border countdown. Makes late comebacks possible and makes the ending tense. | M | **Rule/engine change** (attack math must be identical in client, server validation and ghost replay) |
| 6 | **Weekly difficulty curve for twists** (NYT Mon→Sat, Thursday trick day) | Schedule twists by weekday: Mon Three Banners (easy), Tue/Wed Classic, Thu Rubble Morning (trick), Fri Heavy, Sat Sappers, Sun Classic. Show "Tuesday · Classic Siege" on the splash. | S | Server/config change only (twist selection already exists; no new rules) |
| 7 | **Retroactive integrity** (Trackmania won't edit author times; Balatro seeded runs give no unlocks) | Never change a day's seed, twist or ghost after the first play. Show "Everyone today faces the same champion". If the throne changes hands mid-day, say which ghost each player faced. | S | Server rule (mostly policy and display; ghost-per-run is already recorded) |
| 8 | **Forgiving, decoupled streak** (Duolingo: decoupling gave +3.3% D14; 7-day streak means 2.4x next-day return) | Streak = played at least 1 of 3 runs (not won). Separate "throne streak" (days holding the crown) as a rarer title. Milestone flair at 3/7/30. | S | Server change (streak rule in `social.ts`; no game-rule change) |
| 9 | **Archive of yesterday and "Hall of Kings"** (GeoGuessr previous-day leaderboards) | Splash shows yesterday's champion, the score to beat and how many challengers fell. Also add a 7-day crown roll. | M | Server change (Redis history read) + client display |
| 10 | **Failure-as-spectacle replay** (Super Meat Boy all-attempts replay) | After the 3rd play, a 3-second "your 3 sieges" overlay compares the score curves of all three runs against the champion's curve. | M | Client display-only (timelines exist; needs local storage of today's runs) |
| 11 | **Cosmetic-only rewards, explicitly no power** (Freeman et al. 2022; Supercell power backlash) | Titles and flair only ("Thrice-Crowned", "Wallbreaker"). State "No power-ups for loyalty. The throne is skill only" on the rules card. This is also a fairness selling point for judges. | S | Display / copy only |
| 12 | **Scarcity plus a countdown** (Wordle 1/day; Devvit "come back tomorrow" hook) | On the result card show "2 sieges left today" or, when out, "New champion crowned in 05:12:33". Never sell or grant extra plays. | S | Client display-only (day-close time already defined) |

Priorities given the 12/9 deadline: #1, #2, #4, #11 and #12 are S effort and display-only, so they're the cheapest wins. #6 and #8 are low-risk server tweaks. #5 is the only real rule/engine change, so treat it as post-hackathon unless engine tests (55/55) can be extended to cover it with the same deterministic replay.
