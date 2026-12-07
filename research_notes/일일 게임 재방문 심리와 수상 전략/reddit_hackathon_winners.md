# What Wins Reddit Devvit Game Hackathons (2024–2026)

Research date: 2026-12-07. "Verified" means I read the claim on the cited page myself. Devpost winner lists come from each hackathon gallery's schema.org "winners" ItemList, which I fetched with curl. Sources marked (secondary) are aggregators or mirrors.

> **TIMING ALERT (verified):** The Game of the Day Hackathon deadline is **Dec 8, 2026 @ 6:00pm PST** ([Devpost overview](https://redditgameofday2026.devpost.com/)). The submission period runs from Nov 11, 2026 12:00pm PT to Dec 8, 2026 6:00pm PT, and judging runs Dec 9–16, 2026 ([Rules](https://redditgameofday2026.devpost.com/rules)). Today is Dec 7, so the brief's plan does not fit: 27 hours to feature freeze plus 2 more days to submission ends after the deadline. Check the real deadline now. Once the Submission Period ends, the submission cannot be changed ([Rules §5](https://redditgameofday2026.devpost.com/rules)).

---

## Q1. Past winners: who won Reddit's Devvit hackathons, and what did each game do?

### Takeaway
I found seven Reddit-run Devvit hackathons on Devpost from 2024 to 2026, plus Reddit challenges inside third-party events. Top prizes went to:
- word or puzzle games with an original mechanic (Emoji Charades, Pixel Together, Hexaword)
- games built around user-generated content (UGC) (575, Oneline, BridgeDit's level builder, TinTen)
- asynchronous or "ghost" multiplayer that feels live (Tower Race/Soul Thieves, Delta-V Racing)

Pixelary, Sword & Supper, Hot and Cold, Riddonkulous, Honk and Syllacrostic are traction case studies, not hackathon first prizes. Riddonkulous won an honorable mention, and Honk's developer won a hackathon with a different game, Chook.

### Cited Findings

**Hackathon list (verified via Devpost's public hackathon API search for "reddit" and "devvit")**
- Reddit Games and Puzzles Hackathon: Nov 20 – Dec 18, 2024, $116K
- Hack Reddit 2025: Feb 27 – Mar 28, 2025, $36K
- Fun and Games with Devvit Web: Aug 28 – Sep 19, 2025
- Reddit and Kiro Community Games Challenge: Oct 13–30, 2025, $45K
- Reddit Daily Games Hackathon: Jan 15 – Feb 12, 2026, $40K
- Reddit Mod Tools and Migrated Apps Hackathon: Apr 29 – May 27, 2026, $45K
- Games with a Hook: Jun 17 – Jul 15, 2026, $40K
- Game of the Day: Nov 11 – Dec 8, 2026, $35K

Source: [Devpost hackathon listings](https://devpost.com/hackathons). I also checked each site directly: [redditgamesandpuzzles](https://redditgamesandpuzzles.devpost.com/), [hackreddit](https://hackreddit.devpost.com/), [redditfunandgames](https://redditfunandgames.devpost.com/), [communitygames2025](https://communitygames2025.devpost.com/), [redditdailygames2026](https://redditdailygames2026.devpost.com/), [redditgameswithahook](https://redditgameswithahook.devpost.com/).

**Games and Puzzles Hackathon, 2024 (verified from the gallery)**
- Best Word Game: 1st Emoji Charades, Runner-up PoppedCorn (cryptic anagram of movie plots), 3rd Word Trail Game.
- Best Puzzle Game: 1st Pixel Together, Runner-up N_0V1, 3rd Laddergram.
- Best Tabletop Game: 1st Daily Dungeon, Runner-up Fingerholers, 3rd Suspicious Skyscraper.
- UGC Award: 575, a daily haiku game by Thomas Park.

Source: [gallery](https://redditgamesandpuzzles.devpost.com/project-gallery). Reddit's blog confirms the list with creator names, and adds honorable mentions Froggy Flight, Grumpy Granny, Wibbit, Around the World with Snoo and Snoo Pet: [Devvit blog, "$49K Hackathon is Live! Get Inspired by Past Winners", Sep 11 2025](https://developers.reddit.com/docs/blog/hackathon-inspiration).

**Hack Reddit, 2025 (verified from the gallery)**
- First Place: Chook (project slug "hivemind"). Runner-up: KarmaCrunch.
- Honorable mentions: Hightier, Fan Verse, Riddonkulous, Chronle, PixIsle, reGGGGo, Don't Touch the Thermostat, Leap Craft, Karma Street, Clikkit.
- Source: [gallery](https://hackreddit.devpost.com/project-gallery).
- Chook is a collaborative 3D game in three.js. Redditors share one button to feed a chicken and keep it walking. When it dies, the app auto-creates a post with its ranking, distance walked, and the top contributors' names and avatars ([Devpost: chook](https://devpost.com/software/hivemind-l0vmfr)).

**Fun and Games with Devvit Web, Sep 2025 (verified)**
- Best UGC App: Oneline, by u/Due_Analyst_5617.
- Best Daily Game App: Hexaword, by u/another_moose.
- 16 honorable mentions, including Colorwar, Split Sketch, MiceMazeRace, BlockJam, Snoo's Crown, Wordpaths, Exquisite Deck and Wreflecto (a daily word square).
- Reddit called it "one of our most competitive hackathons yet… The level of polish across the board was inspiring, and the scoring was razor-close."
- Sources: [Devvit blog, Oct 1 2025](https://developers.reddit.com/docs/blog/fun-and-game-hackathon-winners); [gallery](https://redditfunandgames.devpost.com/project-gallery).
- Hexaword is a daily puzzle. Each day you get 6 syllable tiles and a target hexagonal shape, and every pair of neighboring tiles must form a word. The creator says it was inspired by Syllacrostic. Fastest solves are stored in Redis, and players see a stats screen with their rank ([Devpost: hexaword](https://devpost.com/software/hexaword)).
- Oneline: you draw a word in one continuous stroke and others guess it. It has progressive difficulty, XP and levels, community word submissions with voting, Redis sorted-set leaderboards and a "mobile-optimized… immersive mode" ([Devpost: oneline](https://devpost.com/software/oneline-nr4l1c)).

**Reddit and Kiro Community Games Challenge, Oct 2025 (verified from the gallery)**
- Best Game – Community Play: Tower Race.
- Best Kiro Developer Experience: BlockRift.
- 15 honorable mentions, including DRAWPHONE, Golfddit, Skyscrabbel, Thread Square and HexIsles.
- Source: [gallery](https://communitygames2025.devpost.com/project-gallery).
- Tower Race is "a fully asynchronous multiplayer game that still gives players the feeling of playing synchronously… adds more excitement and FOMO." You race a tower's owner, fight a boss and steal the Power Core, which lets you build your own tower and earn souls from the players who fail in it ([Devpost: tower-race](https://devpost.com/software/tower-race)).
- Phaser reports a game called *Soul Thieves* by Levasho (u/Mean-Lavishness-1648) that won a $15,000 grand prize in a $40K Reddit hackathon. It reports over 1,100 players, 770 towers built and a peak of over 5,000 players in one day ([Phaser news, May 2026](https://phaser.io/news/2026/05/reddit-hackathon-winner-phaser-game)). *Inferred:* Soul Thieves is Tower Race renamed, because the mechanics are identical. Phaser's "$40K" does not match Devpost's $45K pool for the Kiro challenge.

**Reddit Daily Games Hackathon, Jan–Feb 2026 (verified from the gallery)**
- Best Daily Game: BridgeDit! Cosy Bridge-Building.
- Best Mobile Game Play: SerpenTiles.
- Best Use of User Contributions: krawlings.
- Best Use of GameMaker: Sneakle.
- 10 honorable mentions: Iso Chess, Totalled, Just Golf It, Spectrum 6, ModDesk 98, XO Math Puzzles, Just Meme It, Monster Dating, Fully Packed and Quipit.
- Source: [gallery](https://redditdailygames2026.devpost.com/project-gallery).
- BridgeDit is a 3D (three.js) bridge-building physics puzzle "inspired by classics like Poly Bridge." It has leaderboards for "lowest cost, shortest time", an in-game level builder, regular daily challenges, an earthquake twist, graphics themes and "first-class support for both mobile and desktop." Its submission linked a tutorial video, and the creator says they built it in 2 weeks ([Devpost: bridgedit](https://devpost.com/software/bridgedit-cosy-bridge-building)).
- SerpenTiles is a "meditative" daily hex-tile puzzle with 4 scoring modes. Its "Reddit-Y" features are a daily discovery feed, a leaderboard for each daily puzzle, sharing a result snapshot as a post or comment, a creation count shown in user flair, and colorblind-friendly tile themes ([Devpost: serpentiles](https://devpost.com/software/serpentiles)).
- krawlings is a virtual pet with daily care, streaks that unlock hats, and a platformer level editor. "Waving" at someone else's pet posts a unique GIF as a comment ([Devpost: krawlings](https://devpost.com/software/krawlings)).

**Games with a Hook, Jun–Jul 2026 (verified from the gallery)**
- Best App with a Hook: Sketchy Solutions.
- Best Use of Retention Mechanics: Reddictionary.
- Best Use of User Contributions: TinTen.
- Best Use of Phaser: Cattack!.
- 10 honorable mentions: Rabbit Hole, Left for Loot, Guess By, Myndrot, Miirps, The Last Draft, Delta-V Racing, Echoic, Gradient Descent and Hearthvale.
- Source: [gallery](https://redditgameswithahook.devpost.com/project-gallery).
- Sketchy Solutions: the poster sets an absurd problem, other players draw "insane inventions" to solve it, and the top-voted ones are displayed. Every submission stays inside a single post ([Devpost](https://devpost.com/software/sketchy-solutions)).
- Reddictionary: the community proposes words, then submits and upvotes definitions and photos as comments. The winners become permanent dictionary entries ([Devpost](https://devpost.com/software/reddictionary)).
- Delta-V Racing (honorable mention): "Players race ghost recordings," most circuits are player-made, and there are daily tracks and leaderboards ([Phaser winners article](https://phaser.io/news/2026/08/games-with-a-hook-hackathon-phaser-winners)).
- Phaser says the overall prize was $15K and Best Use of Phaser was $5K ([same article](https://phaser.io/news/2026/08/games-with-a-hook-hackathon-phaser-winners)).

**Other Reddit challenges**
- Skyboard, a collaborative pixel city-builder MMO, won Reddit's "Silly Sh!t Challenge" at Bolt's World's Largest Hackathon. Runners-up were Froggy Flight, Grumpy Granny, Wibbit, RunningWithSnoo and bolt_gigapet ([Devvit blog, Jul 30 2025](https://developers.reddit.com/docs/blog/skyboard-wins)).

**Status of the example games named in the brief**
- **Pixelary:** made by Reddit's own design lead. It "began as a hackathon project" (an internal one in Nov 2023) and now has over 65,000 subscribers. It was not a Devpost winner ([Devvit blog, Pixelary](https://developers.reddit.com/docs/blog/pixelary)).
- **Sword & Supper:** a studio game by Cabbage Systems, not a hackathon winner ([Devvit blog](https://developers.reddit.com/docs/blog/sword-and-supper)).
- **Riddonkulous:** honorable mention at Hack Reddit 2025 (gallery above).
- **Honk:** a post-hackathon game by the developer who won Hack Reddit with Chook ([Devvit blog, Honk](https://developers.reddit.com/docs/blog/honk)).
- **Syllacrostic:** an entry in the Dec 2024 hackathon, later acquired by Reddit (Q3).
- **Hot and Cold:** I found no record of it winning a hackathon. Reddit cites it as an example daily game (Q2).
- **Chess Quiz and Farm Merge Valley:** I found no Devpost winner record for either. Farm Merge Valley's published traction is from Discord, not Reddit ([Discord case study](https://discord.com/developer-case-studies/farm-merge-valley)).

### Inferences
- **What winners have in common:**
  1. One original rule twist on a familiar genre: syllables on a hex grid, drawing in a single stroke, bridge-building with earthquakes, a tower race against the owner's ghost.
  2. A loop that produces new posts or comments.
  3. Visible competition, such as a leaderboard for each daily puzzle or a cost-and-time race.
  4. Strong mobile play.
- Category prizes often go to whichever entry is best at a single mechanic: mobile (SerpenTiles), UGC (krawlings, TinTen), retention (Reddictionary). A polished entry that is excellent at one thing beats an entry that is broad but shallow.
- Racing a ghost asynchronously has already won or placed twice (Tower Race 1st, Delta-V Racing HM). Throne of Chains' ghost duel therefore has a proven pattern behind it, but it is no longer novel on its own. The daily twist has to carry the originality.

### Gaps
- For the 2026 Daily Games and Games with a Hook events, Reddit did not publish per-game judge comments on any page I could read. "Why it won" is inferred from the descriptions.
- I could not verify the Kiro challenge prize amounts on Devpost. The $15K comes from Phaser only.
- I found no hackathon record for Chess Quiz.

---

## Q2. What criteria do the judges state?

### Takeaway
Since 2025 Reddit has used the same four equally weighted criteria: **Delightful UX, Polish, Reddit-y, and Daily/Recurring Content**. The 2026 pages add explicit lists of what makes an entry stand out and what Reddit does *not* want: AI slop, on-the-nose Reddit theming, common ideas or clones, and games that do not run on Reddit. Judges score mainly from the demo post.

### Cited Findings
**Game of the Day 2026 rules (verified)**
- Judging has two stages. Stage One is pass/fail on whether the entry fits the theme and uses the required APIs. Stage Two scores four "equally weighted" criteria.
- Ties are broken by criterion order, so **Delightful UX is the first tiebreaker**.
- Source: [Rules §6](https://redditgameofday2026.devpost.com/rules).

The four criteria, quoted verbatim:
- **Delightful UX:** "Experiences should be built with exciting layouts and themes… it should be easy and fun to uncover what the app has to offer."
- **Polish:** "as close to publishable as possible and compliant with Devvit Rules. Judges should be able to understand everything we need to know by interacting with example posts. The closer to launch quality, the higher the score."
- **Reddit-y:** "have their own identity, be community-minded, and bring something fresh… The best apps will bring a community together."
- **Daily Content:** "Does your app create recurring content, challenges, and intrigue?… should make smart use of fresh content."

Source: [Devpost overview](https://redditgameofday2026.devpost.com/).

**How Reddit defines a "Daily Game" (verified)**
- A "bite-sized daily experience" that is "easy to get the hang of, have a satisfying daily loop," with "Bonus points for layering in Reddit features like flair, comments, snoovatars, streaks."
- Examples Reddit names: r/hotandcold, r/colorpuzzlegame, r/syllo, r/pocketgrids.
- Source: [overview](https://redditgameofday2026.devpost.com/).

**"Things that will make your Daily Game stand out" (verified, paraphrased closely)**
- **Intuitive Onboarding:** "Rely on contextual hints rather than overwhelming wall-of-text instructions."
- **Visual Craft:** accessible contrast, legible text, uncluttered controls, responsive feedback; "Avoid… unstyled generic components."
- **Calibrated Daily Content:** "legible, fair, and solvable with a well-calibrated difficulty curve."
- **Focused Gameplay:** the start screen should highlight "game name, description, date, attribution, stats," with no clutter during play.
- **Clear End States & Re-engagement Loops:** "a clear result card that offers a meaningful next step… stats, streaks, a place to comment, or a subreddit subscription prompt. Don't overwhelm players with multiple end screens."

Source: [overview](https://redditgameofday2026.devpost.com/).

**"What we're NOT looking for" (verified)**
- **AI slop:** "it shouldn't be obvious the moment we open your app. Fit the UI in the viewport, give your app a unique identity, make it accessible."
- **On-the-nose Reddit theming:** "Reddit-y does not mean the game is about Reddit, karma, subreddits, Snoo… Reddit-y means human-first, embracing community, meritocracy, creativity."
- **Common ideas:** "we see a lot of: space shooters, clone apps of popular games, simple platformers, collaborative storytelling apps, and trivia apps."
- **Not running on Reddit:** "You simply cannot place… if your game isn't running on Reddit."

Source: [overview](https://redditgameofday2026.devpost.com/). The [Games with a Hook overview](https://redditgameswithahook.devpost.com/) has nearly identical wording, and adds "bonus points for a good mobile experience" and "well tested and concept-complete will score higher."

**Earlier events**
- Sep 2025 blog: "we go beyond 'fun to play.' We also look for: Delightful user experiences; Polished, thoughtful UI; That unique sense of 'Reddity-ness'; **How well the game might work in Reddit feeds**" ([Devvit blog](https://developers.reddit.com/docs/blog/hackathon-inspiration)).
- The Daily Games 2026 criteria were Delightful UX, Polish, Reddit-y and Recurring Content, plus a criterion for GameMaker. That event required "good mobile performance", and "Judges will mainly evaluate community play through the demo" ([startupnetworks summary](https://www.startupnetworks.co.uk/links/link/29093-the-reddit-daily-games-hackathon/), secondary).

**Reddit staff and the design guidance it publishes**
- Knut Synstad, Reddit's design lead, who made Pixelary:
  - Build a "content flywheel": drawing creates posts and guessing creates comments.
  - "Create a distinctive first screen… If your post looks the same every time, it risks being ignored as a repost."
  - Keep calls to action few.
  - "Build for N players": asynchronous play.
  - Source: [Devvit blog](https://developers.reddit.com/docs/blog/pixelary).
- Marcus Wood, Staff Engineer:
  - "A majority of Reddit's logged-in user base accesses the platform via mobile."
  - Tap targets of 44x44px, key buttons near the bottom of the screen, in-game overlays and tutorials.
  - "Integrate with Reddit, but Don't Spam": no auto-progress comment floods. Prompt players to comment "only after an 'aha' moment."
  - "Apps that lead to more posts are the ones that win." "Build tools, not just toys."
  - Source: [Devvit blog](https://developers.reddit.com/docs/blog/mobile-first-development).

### Inferences
- Polish is judged from the demo post. A judge who opens the post on a phone, cold, is the real test. Text-only Devpost material counts for little, although the rules allow judges to score from text and video alone.
- Delightful UX breaks ties, so first-screen charm and juicy feedback are worth more than extra features at the margin.
- A chain-matching puzzle sits near "clone apps of popular games" (match-3). The originality of the ghost duel and the daily twist must be obvious within the first 5 seconds.

### Gaps
- I did not find any Reddit post that scores or critiques specific losing entries.

---

## Q3. Which daily or recurring Devvit games got real traction, and why?

### Takeaway
Traction came from loops that create new feed content: UGC levels, riddles or drawings that become posts, and comments as gameplay. Developer presence in the community and a one-tap mobile experience also mattered. A daily puzzle alone shows less public evidence of traction than UGC games do, though Syllacrostic is the exception.

### Cited Findings
- **Honk:** over 300,000 subscribers. Its creator says: "once I added the level builder, things really took off. People immediately started creating a new level every minute… That fresh content kept pulling in new users through Reddit's feed algorithm." His advice is "Embrace UGC," "Think mobile-first," and "Launch early." The game also has a live leaderboard, cosmetics and quests, and has no pay-to-win ([Devvit blog, Oct 10 2025](https://developers.reddit.com/docs/blog/honk)).
- **Riddonkulous:** user-generated riddles. In 30 days it reached "30K+ subscribers, Tens of thousands of active players, 10M+ views, 8,000+ community riddles," and over 33K subscribers by June 2025. What the developer says worked:
  - one-tap play; "Optimize for the home feed"
  - "Lean into Reddit-native features. Flair changes, snoovatar lookups, automated comments"
  - cross-post Raid events
  - paid hints that unlock for everyone
  - devnotes and megathreads
  - Source: [Devvit blog, Jun 17 2025](https://developers.reddit.com/docs/blog/riddonkulous).
- **Pixelary:** over 65,000 subscribers, driven by its content flywheel and a first screen that differs on every post ([Devvit blog](https://developers.reddit.com/docs/blog/pixelary)).
- **Sword & Supper:** each mission is a user-created post, and creators write taunts for their enemies. It launched in phases: a closed beta of a few hundred players, then an early-access subreddit, then a full discovery rollout. Players can buy premium maps, which everyone can then play ([Devvit blog, Aug 11 2025](https://developers.reddit.com/docs/blog/sword-and-supper)).
- **Tower Race / Soul Thieves:** over 1,100 players, 770 towers built, and a peak of over 5,000 players in one day ([Phaser](https://phaser.io/news/2026/05/reddit-hackathon-winner-phaser-game)).
- **Syllacrostic:** the creator (u/JeffBritches) posted on r/Devvit on Aug 26, 2025 that Reddit had acquired it, after it "quickly gained a loyal player base and earned some of our Developer Funds." It was built for the Dec 2024 hackathon. Source: [r/Devvit via a mirror](https://libreddit.winscloud.net/r/Devvit) (secondary, original not verified).
- **Games Reddit names as bringing users back day after day:** r/honk, r/colorpuzzlegame, r/bunnytrials, r/alignmentchartFills, r/hotandcold, r/dailyguess, r/bridgedit, r/battlebirds, r/kraw…, r/LETTERSET ([Games with a Hook overview](https://redditgameswithahook.devpost.com/)). BridgeDit, the 2026 Best Daily Game winner, is on this list, so the hackathon winner went on to become a retention example.
- **Developer Funds:** Reddit pays developers based on engagement milestones. A Devvit blog mirror gives the cap as up to $167,500 per app ([search snippet](https://tourism-pro-counties-prototype.trycloudflare.com/docs/blog), secondary and unverified).
- **Community norms:** pin an explainer, set up post flair for bugs, guides, UGC and events, and contact no more than 3–5 communities a day ([Devvit Community Engagement Playbook](https://developers.reddit.com/docs/guides/best-practices/community_games)).

### Inferences
- The traction mechanics that recur most often:
  1. UGC that becomes posts
  2. leaderboards for each puzzle or each day
  3. comments used as gameplay or as the end-of-game action
  4. flair showing progress (SerpenTiles' creation count, Riddonkulous)
  5. community events
- A ghost or champion system is a natural UGC loop: each player's best run becomes the next person's opponent. Present it that way.

### Gaps
- I found no public DAU or retention numbers for Hot and Cold, Syllo or Color Puzzle Game.
- I found no TechCrunch or Verge coverage of the 2025–2026 Devvit games. The only press piece was [Outlook Respawn, Jul 28 2026](https://respawn.outlookindia.com/gaming/gaming-originals/critical-state-and-the-case-for-reddit-as-a-game-platform), which has no Devvit-wide numbers.

---

## Q4. What goes into a winning submission package?

### Takeaway
The demo post is the core artifact. The video is **optional, under 1 minute**, and judges "are not required to watch beyond one minute." The text must explain features and say what was built during the hackathon period.

### Cited Findings (Game of the Day 2026 rules and overview, verified)
- **Required:**
  - a text description of features and functionality
  - a link to the app listing on developers.reddit.com
  - a demo post: a link to a test subreddit and a post running the game
- The demo post must be "in a public subreddit with less than 200 members." Alternatively, install devvit-dev-bot so admins can join automatically.
- "Judging will score your game based on the demo link, so make sure to make the experience as self explanatory as possible."
- Video: optional, "less than one (1) minute," publicly hosted on YouTube, Vimeo, Facebook Video or Youku.
- **Do not publish the app.** It can stay private: "we would prefer that you wait until after the hackathon concludes to publish."
- **Existing projects** must have been "significantly updated" during the period, and the entrant should explain how. Projects that won a previous Reddit hackathon are ineligible.
- **Best Ported Daily Game ($6K):** only for your own existing IP, and you must say it is a port.
- Each project can win only one prize.
- **Prizes:** Best Daily Game $15K, Best Ported $6K, 10 honorable mentions at $1K each, 6 Devvit Helper awards at $500, 5 Feedback awards at $200.
- The game must "function as depicted in the video and/or expressed in the text."

Sources: [Rules](https://redditgameofday2026.devpost.com/rules); [overview](https://redditgameofday2026.devpost.com/).

**What winning write-ups look like (verified examples)**
- They use Devpost's standard headings: Inspiration / What it does / How we built it / Challenges / Accomplishments.
- They include GIFs or screenshots captioned for mobile ("Playing Hexaword on mobile").
- They list explicit "Reddit-Y" features (SerpenTiles).
- They link a tutorial video (BridgeDit).
- They name the game they were inspired by, openly (Hexaword names Syllacrostic; BridgeDit names Poly Bridge).

Sources: [Hexaword](https://devpost.com/software/hexaword), [SerpenTiles](https://devpost.com/software/serpentiles), [BridgeDit](https://devpost.com/software/bridgedit-cosy-bridge-building).

### Inferences
- Under-minute videos are the norm. Show gameplay in the first 3 seconds, since judges may stop at 60 seconds.
- The demo subreddit should look lived-in: a pinned explainer, flair, a few prior days of puzzles and seeded comments. This matches Reddit's playbook advice ([playbook](https://developers.reddit.com/docs/guides/best-practices/community_games)).

### Gaps
- No video requirements beyond length and hosting are published.

---

## Q5. Common reasons games fail to place

### Takeaway
Reddit names the failure modes itself:
- AI-slop UI or UI that overflows the viewport
- generic or common ideas and clones
- on-the-nose Reddit theming
- not running on Reddit
- wall-of-text onboarding
- several end screens
- poor mobile play

### Cited Findings
- All of the above appear on the [Game of the Day overview](https://redditgameofday2026.devpost.com/) and the [Games with a Hook overview](https://redditgameswithahook.devpost.com/).
- Polish: "projects that are well tested and concept-complete will score higher" ([Games with a Hook](https://redditgameswithahook.devpost.com/)).
- Stage One rejects entries that do not fit the theme or do not use the required APIs ([Rules](https://redditgameofday2026.devpost.com/rules)).
- Spamming comments with auto-progress updates hurts reception ([mobile-first blog](https://developers.reddit.com/docs/blog/mobile-first-development)).
- Slow loads, especially for international users, "increased unsubscribe rates" for Pixelary ([Pixelary blog](https://developers.reddit.com/docs/blog/pixelary)).

### Inferences
- Honorable mentions vs. top prizes, inferred from what each set of games does: HM entries are often polished but rely on a familiar premise (golf, chess, memes, dating). Top winners combine a familiar genre with a distinctive rule *and* a UGC or competitive loop. I saw no published rationale for this.
- A risk specific to Throne of Chains: Reddit lists "simple platformers" and "clone apps of popular games" as common, and a 45-second match puzzle could read as a match-3 clone.

### Gaps
- Reddit has published no statistics on disqualifications or rejections.

---

## Implications for Throne of Chains

The deadline problem comes first: Devpost says **Dec 8, 2026, 6:00pm PST**. If that applies, both feature freeze and submission must happen within about 30 hours of now. Reorder the plan below accordingly.

1. **Submit a complete draft on Devpost today, then iterate.** Edits are locked once the period ends ([Rules §5](https://redditgameofday2026.devpost.com/rules)). Include the app listing link, the demo subreddit and post link, the description, and a statement of what was built during Nov 11 – Dec 8. Prior-winner ineligibility and the "significantly updated" rule both make that last part matter.
2. **Make the first 5 seconds of the post sell the duel, not the match puzzle.** The splash screen should show the reigning champion's name or Snoovatar, their score to beat, and today's twist, and it should change each day. This follows Pixelary's "distinctive first screen" ([blog](https://developers.reddit.com/docs/blog/pixelary)) and the "game name, description, date, attribution, stats" start screen ([overview](https://redditgameofday2026.devpost.com/)). It also keeps you out of the "clone" bucket.
3. **Replace any rules text with a 3-step contextual hint on the first run**, for example "chain 3+ → beat the ghost bar → claim the throne." Then go straight into play. Judges cold-open the demo post, and Reddit asks for contextual hints, not walls of text.
4. **Run a mobile pass before freeze.** Play the full 45 seconds on a real phone inside the Reddit app in both light and dark mode. Check that everything fits the viewport without scrolling, that tap targets are at least 44px, that key controls sit in the thumb zone, and that the first run loads fast ([mobile-first blog](https://developers.reddit.com/docs/blog/mobile-first-development)). Mobile is where judges and players are.
5. **Show a single result card at the end.** It should show the win or loss against the ghost, the delta, the streak, the throne rank, and one primary next step. The best next step is "Post your time to the throne log" or "Comment your chain," with subscribe as a secondary action. Don't show multiple end screens (overview, "Clear End States").
6. **Present the ghost as UGC**, in the game, the post and the write-up: "Every throne holder's run becomes tomorrow's challenger." Async ghost duels have placed before (Tower Race won Best Game, and Delta-V Racing's ghost races got an HM). Frame yours as community-generated content, the axis Reddit rewards ("Apps that lead to more posts are the ones that win").
7. **Make the throne log a Reddit-native artifact.** A daily stickied post or comment thread should record each new champion: username, score and the twist. Show this in the demo subreddit. Use flair for titles (e.g., "Throne-holder ×3", streak) the way SerpenTiles and Riddonkulous do. Do not auto-comment every run, because Reddit warns against spam.
8. **Seed the demo subreddit so it looks alive.** Keep it public with fewer than 200 members, or install devvit-dev-bot. Add a pinned "How to play / what's new today" post and post flair (Daily, Throne Log, Feedback). Have at least 2–3 days of daily posts with real ghost runs and comments from testers ([Rules](https://redditgameofday2026.devpost.com/rules); [playbook](https://developers.reddit.com/docs/guides/best-practices/community_games)). Do not publish the app.
9. **Cut, don't add, after freeze.** Remove secondary buttons during play and any unstyled default components. Check contrast and colorblind-safe tile colors; SerpenTiles won Best Mobile with colorblind themes. Polish ranks above feature count, and the "AI slop" check looks for generic UI.
10. **Calibrate the daily twist so it is fair and solvable.** Confirm that the ghost is beatable but not trivial, and that day 1 is clear to a new player. Put the twist's name and one-line rule on the start screen ("Calibrated Daily Content").
11. **Keep the video at 45–55 seconds, starting with gameplay at 0:00.** Sequence: ghost bar racing → chain combo → throne claimed → result card → throne log or flair in the subreddit → today's twist teaser. Use on-screen captions with no long voiceover, and record on a phone frame. Judges need not watch past 60 seconds.
12. **Map the Devpost write-up to the four criteria with literal headings:** Delightful UX / Polish / Reddit-y / Daily Content. Add Inspiration, What it does, How we built it (Devvit Web stack), and What changed during the hackathon. Use mobile GIFs, as Hexaword, SerpenTiles and BridgeDit did. Name your inspiration honestly, and state the one rule that makes it fresh: chain-matching *against a champion's ghost*, with a rotating daily twist.
