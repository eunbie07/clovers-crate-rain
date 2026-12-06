# R3 review: first-time casual player / hackathon judge (Claude)

Inputs: screenshots start/play-incoming/result/desktop (offline practice), game.html, Play.ts tip, README.

## Verdict
First minute is mostly clear and now fair (8 s grace, 57% casual win rate). The three-line start card is readable; the board is legible (shape+color). Remaining problems are about the *first boulder moment* and a *dead-feeling loss*, not rules.

## What still confuses / overwhelms
- Start card: "Join 3 of a kind" never says they must TOUCH (README does). Casual players drop crests in a scatter.
- HUD density at 9 s: 8 simultaneous elements (time, score, sound, tug bar, next x3, combo, best chain, incoming band) + toast. Combo and Best chain are meaningless before first pop.
- Incoming band: tip "Pop crests to smash incoming boulders!" and the band appear together at 0.8 s left of 3 s (screenshot). First-time reader has ~1 s to parse "boulders", so the first volley always lands unexplained. Rule is learnable only on the 2nd hit.
- "YOU" tug bar: both numbers read "0" vs "House Champion 298" with a red-filled bar; reads as "already losing", with no hint of what to do about it.
- Result screen at score 0: "Knocked out ... 951 pts short" is harsh and shows zero feedback on WHY (column overflow). "Boulders smashed 0", "Best chain 0" is a wall of zeros. "How to play" is a tiny link bottom-left.
- Desktop 1280x720: game column is a narrow strip, modal overlaps and covers the board; judges on desktop see a small phone-in-a-void with a clipped HUD behind the modal (top "YOU" row cropped).

## Looks generic / AI-made
- Georgia/serif + parchment card + red CTA + diamond bullets = stock "medieval" template. Four tiles are decent, but title card has no illustration of a castle, chain or throne; "Siege the Throne" is the only flavor.
- Copy is on-theme but vague: "out-siege", "Falls can chain!" is jargon.
- Identical gradient tile sheen on all four tiles; no board/castle art, just a brick pattern.

## Top 5 fixes (impact order)
1. Show the boulder tip EARLY, before the volley. Play.ts ~L503: show tip at t=5 s (3 s before first attack at 8 s grace) with the rule "Boulders incoming! Pop crests to smash them", pause-free, 3 s fade. <30 min.
2. Start card (game.html bullets): reword to "Tap a column to drop a crest. Match 3+ touching crests to pop them." and make pop count visible: 5 min.
3. Result card (game.html #result / game.ts ~L181): on a loss add one-line cause + tip ("Your column 2 filled up. Pop faster or clear tall columns") and open "How to play" by default when score is 0; hide Best chain/Boulders cells at 0. <45 min.
4. Reduce HUD at start: hide Combo and Best chain until first pop; dim tug bar number until first pop. game.css/Play.ts, <30 min.
5. Add one signature visual to the start card (SVG castle silhouette / chain border behind the title, reuse tile symbols) and break serif template with a display font or heavier title treatment; on desktop widen/center the board and scale the modal so it does not cover the board. <1 h.
