# Slice Craft

**One clean cut. Hit the exact ratio.**

**Slice Craft** is a daily tactile geometry game built on **Reddit’s Devvit Web** platform (React 19, Vite, Tailwind CSS 4, Hono, TypeScript, and Redis). Styled like an archival risograph & drafting studio, players drag a single straight cut across geometric shapes to split them into target area percentages—then see how their cut compares to the rest of the subreddit.

---

## How to Play

1. **Read the Target Split** in the top bar (for example, `50% / 50%` or `35% / 65%`—order doesn't matter).
2. **Drag Across the Shape** in one continuous motion from outside one edge to outside the opposite edge.
3. **Watch the Split & Crowd Overlay:** The severed halves spring apart with exact Shoelace-computed percentages, a grade stamp (`🟩 Razor`, `🟨 Sharp`, `🟧 Close`, `🟥 Rough`), and translucent vermilion ink lines showing **where other Redditors cut the same shape**.
4. **Complete All 3 Daily Rounds:**
   - **Round 1 — Warm-Up:** Clean convex polygon (`50% / 50%`)
   - **Round 2 — Precision:** Asymmetric polygon (`30/70` to `40/60`)
   - **Round 3 — Master Cut:** Concave/notched silhouette such as L-Block, Keystone, Anvil, Crest, Chevron, or Kite Notch (`25/75` to `38/62`)

---

## Reddit-Native Features

- **Live Crowd Cut Overlays (Redis):** Every verified cut is quantized and stored in a capped Redis list/sorted set (`cuts:{postId}:{roundIndex}`, capped at 40 recent cuts) and revealed only after you make your cut.
- **Subreddit Percentile, Rank Flair & Daily Streaks:** Final scores are computed server-side and ranked in a Redis sorted set (`lb:{postId}`) to compute your exact `#rank`, subreddit percentile, Top 5 leaderboard, today's median score, consecutive UTC daily streak (`user:{username}:stats`), and automatic subreddit rank flair (`✂️ Master Drafter · 🔥3d`).
- **One-Tap Spoiler Sharing & Subscribe Re-Engagement:** Post your daily scorecard directly to the thread via `reddit.submitComment({ runAs: 'USER' })` with `>! ... !<` spoiler tags, and subscribe to daily drops in one tap (`reddit.subscribeToCurrentSubreddit()`).
- **Craft & Post a Shape (UGC Mode):** Tap 4–8 points on the studio grid (or press **Randomize**), dial in a target ratio (`20/80` to `50/50`), and publish a brand-new playable custom post to the subreddit via `reddit.submitCustomPost({ runAs: 'USER' })`.
- **Automated Daily Posts:** Includes a `0 0 * * *` cron scheduler (`/internal/scheduler/daily-post`) and a moderator menu action (`Post Today's Slice Craft` → `/internal/menu/post-daily`).

---

## Architecture & Tech Stack

- **Shared Computational Geometry (`src/shared/geometry.ts`):** Pure TypeScript 2D polygon clipping (`slicePolygon`) with Simulation-of-Simplicity vertex perturbation, Shoelace area computation, guaranteed-interior label point calculation for concave shapes, and self-intersection validation (`isSimplePolygon`).
- **Deterministic Daily Generator (`src/shared/dailyPuzzles.ts`):** Seeded by UTC date (`YYYY-MM-DD`) and sequential puzzle number (`#001`+).
- **Zero External Assets / CSP-Safe:**
  - Procedural SVG paper-grain filter and drafting dot-grid CSS (`src/client/index.css`).
  - Zero-dependency Web Audio API synthesizer (`src/client/utils/sound.ts`) generating paper-drag ticks, scissor snips, marimba chimes, and muted thuds.
- **Server (`src/server/`):** Hono routes under `/api/*` (`/api/init`, `/api/submit-round`, `/api/complete`, `/api/share-comment`, `/api/create-ugc`) and `/internal/*` (`/internal/menu/post-daily`, `/internal/scheduler/daily-post`, `/internal/triggers/on-app-install`).

---

## Local Development & Devvit Playtest

> Requires Node.js `>=22` (or `>=24` per `package.json`) and an authenticated Devvit CLI session.

```bash
# Install dependencies
npm install

# Type-check both client, server, and shared projects
npm run type-check

# Run ESLint
npm run lint

# Run computational geometry & daily generator unit tests
npm run test:types && node --test dist/types/server/geometry.test.js

# Build client + server bundles for Devvit
npm run build

# Start live Devvit playtest in your test subreddit
npm run dev
```
