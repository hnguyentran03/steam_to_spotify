// Second half of the one-time bot-account authorization (see ../login).
// Exchanges the authorization code and shows the refresh token to put in
// .env.local. Dev-only by design.

import { spotifyRedirectUri } from '@/lib/spotify-auth';

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function GET(req: Request) {
  if (process.env.NODE_ENV === 'production') {
    return new Response(null, { status: 404 });
  }

  const url = new URL(req.url);
  const denied = url.searchParams.get('error');
  if (denied) {
    return textResponse(`Spotify authorization failed: ${denied}`, 400);
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expectedState = readCookie(req.headers.get('cookie'), 'spotify_auth_state');
  if (!code || !state || !expectedState || state !== expectedState) {
    return textResponse(
      'State mismatch or missing code — start again at /api/spotify/auth/login.',
      400
    );
  }

  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) {
    return textResponse('Spotify credentials are not configured.', 500);
  }

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body: [
      'grant_type=authorization_code',
      `code=${encodeURIComponent(code)}`,
      `redirect_uri=${encodeURIComponent(spotifyRedirectUri())}`,
    ].join('&'),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.refresh_token) {
    return textResponse(
      `Token exchange failed (${res.status}). Check that the redirect URI ` +
        `${spotifyRedirectUri()} is registered in the Spotify dashboard, ` +
        'then start again at /api/spotify/auth/login.',
      502
    );
  }

  return textResponse(
    [
      'Bot account connected.',
      '',
      'Add this line to .env.local:',
      '',
      `SPOTIFY_REFRESH_TOKEN=${data.refresh_token}`,
      '',
      'Then restart the dev server. Keep this token secret — treat it like a password.',
    ].join('\n')
  );
}
