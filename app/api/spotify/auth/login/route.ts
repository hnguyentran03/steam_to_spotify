import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { spotifyRedirectUri } from '@/lib/spotify-auth';

// One-time developer setup: visit this route in a browser (logged into the
// bot Spotify account) to start the authorization that yields the
// SPOTIFY_REFRESH_TOKEN for .env.local. Dev-only by design.
export async function GET() {
  if (process.env.NODE_ENV === 'production') {
    return new Response(null, { status: 404 });
  }
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: 'SPOTIFY_CLIENT_ID is not configured' }, { status: 500 });
  }

  const state = randomBytes(16).toString('hex');

  const authorize = new URL('https://accounts.spotify.com/authorize');
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('scope', 'playlist-modify-public playlist-modify-private');
  authorize.searchParams.set('redirect_uri', spotifyRedirectUri());
  authorize.searchParams.set('state', state);

  const res = NextResponse.redirect(authorize);
  res.cookies.set('spotify_auth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 600,
    path: '/api/spotify/auth',
  });
  return res;
}
