import { createHmac, timingSafeEqual } from 'node:crypto';
import { SPOTIFY_ID, SpotifyError } from './spotify';

// Deletion authority is a signed capability handed to the playlist's creator
// at creation time. The server stores nothing: Amplify compute instances are
// ephemeral, so a stored token could vanish before the delete request lands.
function sign(playlistId: string, secret: string): string {
  return createHmac('sha256', secret).update(playlistId).digest('hex');
}

export function mintDeleteToken(playlistId: string): string {
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!secret) throw new SpotifyError(500, 'Spotify credentials are not configured');
  if (!SPOTIFY_ID.test(playlistId)) throw new SpotifyError(500, 'Invalid playlist id');
  return `${playlistId}.${sign(playlistId, secret)}`;
}

// Deliberate asymmetry: mintDeleteToken throws on missing secret (server misconfiguration),
// while verifyDeleteToken returns null (fail closed) — prevents future confusion.
export function verifyDeleteToken(token: string): string | null {
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!secret) return null;
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const playlistId = token.slice(0, dot);
  if (!SPOTIFY_ID.test(playlistId)) return null;
  const expected = Buffer.from(sign(playlistId, secret), 'hex');
  // Buffer.from(..., 'hex') stops at the first non-hex character, so garbage
  // input surfaces as a length mismatch rather than an exception.
  const given = Buffer.from(token.slice(dot + 1), 'hex');
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? playlistId : null;
}
