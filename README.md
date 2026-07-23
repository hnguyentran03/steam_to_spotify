# Steam → Spotify OST Playlist

Turn your Steam playtime into a soundtrack playlist. Enter a Steam ID, and the
app finds every game you've played past a threshold (default 20 hours), matches
each one to its **official soundtrack on Spotify**, and hands you a shareable
playlist or a copyable track list with Spotify links.

```
Steam ID  →  played games  →  OST match  →  review  →  playlist / track list
```

## Features

- **Steam library import** — accepts a SteamID64, vanity name, or full profile
  URL, and filters to games over an adjustable playtime threshold.
- **Soundtrack matching** — searches Spotify and scores candidates with a
  heuristic that favors exact-title official releases and disqualifies covers,
  tributes, and 8-bit/piano rearrangements. No Spotify "OST" flag exists, so
  this ranking does the work.
- **Interactive review** — a step lets you pick multiple albums per game (base
  OST + DLC), exclude games, or manually search Spotify when the auto-match
  isn't confident.
- **Flexible export** — choose one track, the top 5, or the full album per
  release; untick individual tracks; then copy a formatted list or publish a
  real public Spotify playlist.
- **Resilient by design** — per-game degradation (one bad match never sinks the
  batch), SQLite-backed caching of Spotify calls, and graceful fallbacks when
  Spotify's development-mode restrictions block an endpoint.

## How it works

The app is a **five-step wizard**. The client (`components/Wizard.tsx`) holds
the whole run in React state and drives each step; every step calls one thin
API route, which validates input and delegates to a testable `lib/` module.

```mermaid
flowchart LR
    subgraph Browser
        W[Wizard.tsx<br/>client state]
    end
    subgraph Next.js API routes
        R1[/steam/games/]
        R2[/spotify/match/]
        R3[/spotify/tracks/]
        R4[/spotify/playlist/]
    end
    subgraph lib/
        S[steam.ts]
        M[matcher.ts]
        SP[spotify.ts]
        D[delivery/*]
        C[cache.ts]
    end
    subgraph External
        STEAM[(Steam Web API)]
        SPOT[(Spotify Web API)]
    end

    W -->|1. Steam ID + hours| R1 --> S --> STEAM
    W -->|3. game names| R2 --> M
    M --> SP
    W -->|5. album picks| R3 --> SP
    W -->|publish| R4 --> D --> SP
    SP <--> SPOT
    SP <-.cache.-> C
```

The numbered steps the user walks through:

1. **Library** — enter a SteamID64, vanity name, or profile URL and a minimum
   playtime. The app resolves the ID, pulls owned games, and keeps those over
   the threshold, sorted by hours played.
2. **Games** — uncheck any games you don't want to include.
3. **Match** — each game is searched on Spotify (`"<name> original soundtrack"`
   and `"<name> soundtrack"`) and candidates are scored and ranked. Batched in
   chunks of 5 with a progress bar.
4. **Review** — confirm the auto-matches: pick multiple albums per game (base
   OST + DLC), exclude games, or run a manual Spotify search when a match isn't
   confident. Choose one track, the top 5, or the full album per release.
5. **Track list** — the chosen albums expand into tracks. Untick any, then copy
   a formatted list or publish a real public Spotify playlist.

## Architecture

- **Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4**, deployed on
  AWS Amplify (Node 24).
- **No database, no user login.** Spotify reads use app-level **client
  credentials**; an optional **bot-account refresh token** enables playlist
  creation on behalf of anonymous users (client credentials can't create
  playlists).
- **Thin routes, fat `lib/`.** API routes only validate and shape JSON — all
  integration logic lives in `lib/` so it's unit-testable without HTTP.
- **Resilience is built in.** Read routes degrade per-item (one failed game
  never sinks the batch); Spotify calls are cached in SQLite; and known
  development-mode API restrictions (playlist endpoints, track popularity) have
  explicit fallbacks.

### Tech stack

| Area | Choice | Notes |
|------|--------|-------|
| Framework | **Next.js 16** (App Router) | Server route handlers (`app/api/**/route.ts`) + a single client component tree; no separate backend. |
| UI | **React 19** + **Tailwind CSS v4** | Function components with hooks; utility-first styling via `@tailwindcss/postcss`. |
| Language | **TypeScript 5** | Shared domain types in `lib/types.ts` flow through routes, `lib/`, and components. |
| Cache | **`node:sqlite`** (Node built-in) | Zero-dependency local key/value cache with TTLs; requires Node ≥ 22. |
| External APIs | **Steam Web API**, **Spotify Web API** | Steam for the library; Spotify for album search, tracks, popularity, and playlist creation. |
| Auth | Spotify **client credentials** + **OAuth refresh token** | App-level token for reads; bot-account refresh token (optional) for writing playlists. |
| Testing | **Vitest 4** + **Testing Library** + **jsdom** | Fast unit tests for `lib/`, routes, and components — no network. |
| Tooling | **ESLint 9** (`eslint-config-next`) | Linting via `npm run lint`. |
| Hosting | **AWS Amplify** (Node 24) | `amplify.yml` builds `.next` and caches `node_modules` between builds. |

The only runtime dependencies are `next`, `react`, and `react-dom` — everything
else (SQLite, crypto, fetch) comes from the Node standard library, keeping the
footprint small.

### Matching heuristic

Spotify has no "official soundtrack" flag, so `lib/matcher.ts` infers one by
scoring each candidate album against the game name:

- Title contains the game name → **+50** (partial token overlap → +40).
- Strong OST keyword (`original/official … soundtrack`) → **+30**; weaker
  (`soundtrack`, `ost`, `original score`) → +20.
- Real `album` (vs. single/compilation) → **+10**.
- Each extra title token beyond the game name (sequels, "Vol. 5", mod names)
  → **−10** (capped at −30), so the exact-title release ranks first.
- Covers, tributes, piano/8-bit/karaoke rearrangements → **disqualified (0)**.

Candidates below a confidence floor are dropped; anything the top match isn't
confident about is flagged "needs attention" on the review screen.

### Project layout

```
app/
  api/           thin route handlers (steam, spotify: match/tracks/search/playlist/auth)
  page.tsx       landing page → renders the Wizard
components/      Wizard + step UIs (SteamIdForm, GameList, ReviewScreen, ResultsView)
lib/
  steam.ts        Steam Web API client (+ steam-id.ts, normalize.ts)
  spotify.ts      Spotify client: tokens, search, tracks, playlist, popularity
  matcher.ts      album scoring + ranking
  cache.ts        SQLite response cache (fail-open)
  rate-limit.ts   fixed-window limiter for the playlist route
  delivery/       pluggable export: track-list text vs. Spotify playlist
  types.ts        shared domain types
tests/           Vitest coverage across every layer
```

## Local development

The app is already deployed; these steps are for running it locally.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in:
   - `STEAM_API_KEY` — https://steamcommunity.com/dev/apikey
   - `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` — create an app at
     https://developer.spotify.com/dashboard
3. `npm run dev` → http://localhost:3000

Your Steam profile's **Game details** must be public
(Profile → Edit Profile → Privacy Settings).

### Shareable playlists (optional)

The "Create Spotify playlist" button publishes the track list as a public
playlist on a **bot account** — any Spotify account that authorizes this app
once. The creator also gets a Delete playlist button (two-click confirm) that
removes the playlist from the bot account for as long as they stay on the page.
To connect it:

1. In the [Spotify dashboard](https://developer.spotify.com/dashboard), add
   this redirect URI to your app: `http://127.0.0.1:3000/api/spotify/auth/callback`
2. With the dev server running and your browser logged into the bot account,
   visit `http://127.0.0.1:3000/api/spotify/auth/login` and approve access.
   (Use `127.0.0.1`, not `localhost` — Spotify only allows the loopback IP.)
3. Copy the printed `SPOTIFY_REFRESH_TOKEN` line into `.env.local` and restart.

Without this, the playlist button explains it isn't set up; the copyable
track list always works.

## Tests

`npm test` (Vitest) — matcher heuristics, Steam/Spotify clients, delivery,
caching, and API routes.
