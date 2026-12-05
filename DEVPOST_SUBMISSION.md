# Slice Craft — Devpost Submission Kit

Use this ready-to-submit copy and pre-launch checklist when submitting **Slice Craft** to Reddit's hackathon on Devpost.

---

## Project Title
**Slice Craft**

## Tagline (60 chars)
One clean cut. Hit the exact ratio against the subreddit.

---

## Inspiration
Daily 60-second rituals like *Wordle*, *Laddergram*, and *r/Place* thrive on Reddit because everyone faces the exact same prompt—and then rushes to the comments to compare strategies. We wanted to bring that same instant feed magic to **tactile spatial geometry**: no trivia, no reading walls, just one clean drag across a geometric shape to split it to a target ratio, followed immediately by seeing where every other Redditor made their cut.

## What It Does
- **Instant Feed Hook (Inline Splash):** Shows today's Puzzle `#NNN`, a crisp Round 1 silhouette, live player count, your current daily streak, and today's reigning `👑 Leader` to beat before you even tap play.
- **3-Round Calibrated Daily Challenge (~40 seconds):**
  - **Round 1 (Warm-Up):** Convex polygon — target `50% / 50%`
  - **Round 2 (Precision):** Asymmetric polygon — target between `30/70` and `40/60`
  - **Round 3 (Master Cut):** Concave/notched silhouette (L-Block, Keystone, Anvil, Crest, Chevron, Kite Notch, Arrow, Pennant) — target between `25/75` and `38/62`
- **Tactile Risograph Studio & Web Audio:** Dragging illuminates exact edge-crossing points and cut angle without spoiling area. On release, procedural Web Audio plays a scissor *snip* (plus a marimba chord at 95%+ accuracy) while the two halves spring apart perpendicular to your cut with exact Shoelace-computed percentages.
- **Live Crowd Cut Overlays (Redis):** Right after you slice, translucent vermilion lines reveal where up to 40 other Redditors cut that exact round.
- **Subreddit Benchmark, Flair & Spoiler Sharing:** View your `#rank`, subreddit percentile, median score, Top 5 leaderboard, UTC countdown, and one-tap `+ Join r/subreddit` prompt—auto-earning subreddit rank flair (`✂️ Master Drafter · 🔥3d`) and posting a `>! spoiler-tagged !<` scorecard to the comments in one tap.
- **Craft & Post a Shape (UGC Mode):** Draw 4–8 points on the drafting grid (or use a starter preset / Randomize), dial a target split (`20/80`–`50/50`), and publish a brand-new playable custom post straight to the subreddit.

## How We Built It
- **Platform:** Reddit Devvit Web (`@devvit/web/server`, `@devvit/web/client`) with React 19, Vite, Tailwind CSS 4, Hono, TypeScript, and Devvit Redis.
- **Shared Computational Geometry (`src/shared/geometry.ts`):** Pure TypeScript polygon clipping (`slicePolygon`) using Simulation-of-Simplicity perturbation for vertex-grazing cuts, Shoelace area computation, guaranteed-interior label centroids for concave shapes, and self-intersection validation (`isSimplePolygon`).
- **CSP-Safe Zero External Assets:** Procedural SVG paper-grain filter, CSS dot-grid drafting paper, and a zero-dependency Web Audio API synthesizer (`src/client/utils/sound.ts`).
- **Server Authority & Automation (`src/server/`):** Server-side cut re-verification (`/api/submit-round`), atomic leaderboard & streak persistence (`/api/complete`), user-attributed comment & UGC post creation (`runAs: 'USER'`), a moderator menu action (`/internal/menu/post-daily`), and a `0 0 * * *` UTC cron scheduler (`/internal/scheduler/daily-post`).

## Challenges We Ran Into
1. **Accurate Concave Slicing & Label Placement:** Concave silhouettes like L-Blocks and Keystones can place a naive geometric centroid outside the polygon—so we implemented horizontal chord scanning (`computeLabelPoint`) to guarantee percentage badges always land cleanly inside each severed piece.
2. **Zero-Scroll Across Mobile & Tall Posts:** Designing the Splash, Active Board, 3-pane End Card (Splits + Community Cut Map + Top 5), and UGC Editor to fit cleanly inside `375x600` without scrollbars or clipping.
3. **Strict Reddit Webview CSP:** Eliminating all external fonts, images, and audio files in favor of inline SVG filters and synthesized Web Audio.

---

## Pre-Submission Launch Checklist
1. **Live Subreddit & Verified Posts (`v0.0.4`):**
   - **App Listing (uploaded, kept private/unpublished per rules):** `https://developers.reddit.com/apps/slice-craft`
   - **Subreddit:** `https://www.reddit.com/r/slice_craft_dev/` (`u/devvit-dev-bot` is installed as moderator; optionally also toggle `Mod Tools -> Privacy -> Public` so any judge link-click opens directly).
   - **Live Daily Post:** `https://www.reddit.com/r/slice_craft_dev/comments/1yd3cff/slice_craft_339_daily_precision_cut_20261205/`
   - **Live UGC Post (created via Craft Challenge):** `https://www.reddit.com/r/slice_craft_dev/comments/1ydan6y/slice_craft_challenge_keystone_test_3565/`
2. **Quick Manual Playtest Before Recording Video:**
   - [ ] Play all 3 daily rounds via pointer drag on `1yd3cff` (verify spring split, Web Audio, crowd cut lines, End Card, `+ Join r/slice_craft_dev`, rank flair, and **Share to Comments**).
   - [ ] Test moderator menu item **"Post Today's Slice Craft"**.
3. **Upload Only (DO NOT Publish to App Review!):**
   > **Hackathon Rule:** *"Your app does not need to be published to qualify for this event. In fact, we would prefer that you wait until after the hackathon concludes to publish your app... upload and playtest only, not publishing."*
   ```bash
   # Runs type-check, lint, and devvit upload (keeps app private while qualifying!)
   npm run deploy
   ```
   Do **NOT** run `npm run launch` (`devvit publish`) until after the hackathon concludes.
4. **Submit on Devpost (`redditgameofday2026.devpost.com`) Before Dec 8, 2026 @ 6:00pm PT (Dec 9 @ 7:00am GMT+5):**
   - **App listing:** `https://developers.reddit.com/apps/slice-craft`
   - **Demo post:** `https://www.reddit.com/r/slice_craft_dev/comments/1yd3cff/slice_craft_339_daily_precision_cut_20261205/` (and subreddit `https://www.reddit.com/r/slice_craft_dev/`)
   - **Demo video (< 1 minute):** Upload publicly to YouTube or Vimeo (judges are not required to watch past 1:00).
   - **Optional Feedback Survey (for $200 Feedback Award):** Submit actionable Devvit SDK/UX feedback via the official Google Form linked in the Devpost rules.
   - **Optional Public Repo:** Link your GitHub repository containing the root `README.md`.
5. **Record a 45-Second Demo Video (< 1 Minute Hard Cap):**
   - `0:00–0:08`: Feed scroll → Inline Splash (`👑 Leader`, streak, 1-tap **PLAY TODAY'S CUT**).
   - `0:08–0:25`: Slice Rounds 1–3 (highlight live edge dots, spring split, Web Audio, crowd cut overlay).
   - `0:25–0:35`: End Card (Top 5, Community Cut Map, 1-tap **Share to Comments** showing the live spoiler comment).
   - `0:35–0:45`: **Craft a Shape** → **Post to Subreddit** → Open the new playable UGC post.
