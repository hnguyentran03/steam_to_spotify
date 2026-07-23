import { NextResponse } from 'next/server';
import { mintDeleteToken, verifyDeleteToken } from '@/lib/delete-token';
import { spotifyPlaylist } from '@/lib/delivery/spotify-playlist';
import { rateLimit } from '@/lib/rate-limit';
import {
  playlistBotConfigured,
  SPOTIFY_ID,
  SpotifyError,
  unfollowPlaylist,
} from '@/lib/spotify';
import type { Track } from '@/lib/types';

export const maxDuration = 60;

const MAX_TRACKS = 1000;
const MAX_GAME_NAME = 200;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
// 5 playlists per IP per 10 minutes — roomy for a person clicking the button,
// hostile to scripts hammering the shared bot account.
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

// Cross-site browser requests carry a foreign Origin; same-origin pages and
// non-browser clients pass. This is CSRF protection — scripted abuse is the
// rate limit's job.
function rejectCrossOrigin(req: Request): NextResponse | null {
  const origin = req.headers.get('origin');
  if (!origin) return null;
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    // leave originHost null; mismatch below rejects it
  }
  // Behind a proxy (Amplify/CloudFront) req.url carries the internal host;
  // the public hostname the browser saw arrives in x-forwarded-host. Browsers
  // can't set that header cross-site, so trusting it doesn't weaken the check.
  const requestHost =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    new URL(req.url).host;
  if (originHost !== requestHost) {
    return NextResponse.json({ error: 'Cross-origin requests are not allowed' }, { status: 403 });
  }
  return null;
}

// Extract client IP for rate limiting. x-forwarded-for's first entry is
// client-suppliable (CloudFront appends the real viewer IP at the END), so the
// per-IP rate limit is best-effort and spoofable — consistent with rate-limit.ts.
function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

// This route performs a privileged side effect (creating a public playlist on
// the shared bot account) for anonymous users, so it gets CSRF and abuse
// guards the read-only routes don't need.
function isValidTrack(t: unknown): boolean {
  if (!t || typeof t !== 'object') return false;
  const { trackId, gameName } = t as Track;
  return (
    typeof trackId === 'string' &&
    SPOTIFY_ID.test(trackId) &&
    typeof gameName === 'string' &&
    gameName.length <= MAX_GAME_NAME &&
    !CONTROL_CHARS.test(gameName)
  );
}

export async function POST(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;

  if (!rateLimit(`playlist:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json(
      { error: 'Too many playlists created from your network — try again in a few minutes.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const tracks = (body as { tracks?: unknown })?.tracks;
  const valid =
    Array.isArray(tracks) &&
    tracks.length > 0 &&
    tracks.length <= MAX_TRACKS &&
    tracks.every(isValidTrack);
  if (!valid) {
    return NextResponse.json(
      { error: `tracks must be a list of 1–${MAX_TRACKS} tracks` },
      { status: 400 }
    );
  }

  if (!playlistBotConfigured()) {
    return NextResponse.json(
      {
        error:
          'Playlist creation is not set up on this server — the bot account is not connected. See the README (SPOTIFY_REFRESH_TOKEN).',
      },
      { status: 501 }
    );
  }

  try {
    const result = await spotifyPlaylist.deliver(tracks as Track[]);
    return NextResponse.json({
      url: result.url,
      name: result.name,
      deleteToken: mintDeleteToken(result.id),
    });
  } catch (err) {
    console.error('playlist route failed:', err);
    if (err instanceof SpotifyError) {
      return NextResponse.json(
        { error: 'Spotify rejected the playlist request. Please try again in a minute.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: 'Something went wrong creating the playlist. Please try again.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const csrf = rejectCrossOrigin(req);
  if (csrf) return csrf;

  if (!rateLimit(`playlist-delete:${clientIp(req)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json(
      { error: 'Too many delete requests from your network — try again in a few minutes.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const token = (body as { token?: unknown })?.token;
  if (typeof token !== 'string' || token === '') {
    return NextResponse.json({ error: 'token is required' }, { status: 400 });
  }

  if (!playlistBotConfigured()) {
    return NextResponse.json(
      {
        error:
          'Playlist creation is not set up on this server — the bot account is not connected. See the README (SPOTIFY_REFRESH_TOKEN).',
      },
      { status: 501 }
    );
  }

  const playlistId = verifyDeleteToken(token);
  if (!playlistId) {
    return NextResponse.json({ error: 'Invalid delete token' }, { status: 403 });
  }

  try {
    await unfollowPlaylist(playlistId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('playlist delete failed:', err);
    if (err instanceof SpotifyError) {
      return NextResponse.json(
        { error: 'Spotify rejected the delete request. Please try again in a minute.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: 'Something went wrong deleting the playlist. Please try again.' },
      { status: 500 }
    );
  }
}
