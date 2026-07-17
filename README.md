# Steam → Spotify OST Playlist

Enter a Steam ID → find every game past a playtime threshold (default 20 hours) → match each game
to its official soundtrack on Spotify → get a shareable Spotify playlist, or a
copyable track list with Spotify links.

Built with Next.js (App Router) + TypeScript. No database, no user login:
Spotify is accessed with app-level client credentials only.

## Setup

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
once. To connect it:

1. In the [Spotify dashboard](https://developer.spotify.com/dashboard), add
   this redirect URI to your app: `http://127.0.0.1:3000/api/spotify/auth/callback`
2. With the dev server running and your browser logged into the bot account,
   visit `http://127.0.0.1:3000/api/spotify/auth/login` and approve access.
   (Use `127.0.0.1`, not `localhost` — Spotify only allows the loopback IP.)
3. Copy the printed `SPOTIFY_REFRESH_TOKEN` line into `.env.local` and restart.

Without this, the playlist button explains it isn't set up; the copyable
track list always works.

## Tests

`npm test` (Vitest) — matcher heuristics, Steam/Spotify clients, API routes.

## How matching works

Spotify has no "official soundtrack" flag, so each game is searched as
"<name> original soundtrack" / "<name> soundtrack" and candidates are scored:
title must contain the game name; official-soundtrack keywords score higher;
extra title words (sequels, "Vol. 5", mod names) score lower;
tribute/cover/piano/8-bit albums are disqualified. A review screen lets you
pick multiple albums per game (e.g. base OST + DLC), exclude games, or
manually search for more albums before exporting. On the results screen,
individual tracks can be unticked before copying the list.

## Future work

- Cache game → OST matches across users.
