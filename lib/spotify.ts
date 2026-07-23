import { cacheGet, cacheSet } from './cache';
import { chunk } from './chunk';

// Spotify IDs are base-62. Rejecting anything else keeps client-supplied ids
// from smuggling path or query syntax into upstream API URLs.
export const SPOTIFY_ID = /^[A-Za-z0-9]{1,64}$/;

const SEARCH_TTL_MS = 24 * 60 * 60 * 1000;
// Shorter window for empty results so newly released OSTs surface same-day.
const EMPTY_SEARCH_TTL_MS = 6 * 60 * 60 * 1000;
// Album track lists are immutable in practice.
const ALBUM_TRACKS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class SpotifyError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'SpotifyError';
  }
}

export interface SpotifyAlbum {
  id: string;
  name: string;
  album_type: string;
  artists: { name: string }[];
  images: { url: string; width: number }[];
  external_urls: { spotify: string };
}

export interface SpotifyAlbumTrack {
  id: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  external_urls: { spotify: string };
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let cachedUserToken: { value: string; expiresAt: number } | null = null;

export function clearTokenCache(): void {
  cachedToken = null;
  cachedUserToken = null;
}

async function tokenRequest(body: string): Promise<{ value: string; expiresAt: number }> {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new SpotifyError(500, 'Spotify credentials are not configured');

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body,
  });
  if (!res.ok) throw new SpotifyError(res.status, 'Failed to obtain Spotify token');
  const data = await res.json();
  return { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
}

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 30_000) return cachedToken.value;
  cachedToken = await tokenRequest('grant_type=client_credentials');
  return cachedToken.value;
}

// The "bot account" is whichever Spotify account authorized this app once via
// /api/spotify/auth/login; its refresh token lets the server create playlists
// on that account. Client-credentials tokens cannot create playlists.
export function playlistBotConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_REFRESH_TOKEN);
}

async function getUserToken(): Promise<string> {
  if (cachedUserToken && Date.now() < cachedUserToken.expiresAt - 30_000) {
    return cachedUserToken.value;
  }
  const refreshToken = process.env.SPOTIFY_REFRESH_TOKEN;
  if (!refreshToken) throw new SpotifyError(500, 'SPOTIFY_REFRESH_TOKEN is not configured');
  cachedUserToken = await tokenRequest(
    `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`
  );
  return cachedUserToken.value;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  asUser?: boolean; // authenticate as the bot account instead of the app
}

// 401 (stale token) and 429 (rate limit) are independent failure modes, so
// each gets its own single-retry budget.
interface RetryBudget {
  auth: boolean;
  rate: boolean;
}

async function spotifyFetch(
  path: string,
  options: RequestOptions = {},
  retried: RetryBudget = { auth: false, rate: false }
): Promise<unknown> {
  const token = options.asUser ? await getUserToken() : await getToken();
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (res.status === 401 && !retried.auth) {
    if (options.asUser) cachedUserToken = null;
    else cachedToken = null;
    return spotifyFetch(path, options, { ...retried, auth: true });
  }
  if (res.status === 429 && !retried.rate) {
    const raw = res.headers.get('Retry-After');
    const parsed = raw === null ? 1 : Number(raw);
    const seconds = Math.min(Number.isFinite(parsed) ? Math.max(parsed, 0) : 1, 10);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    return spotifyFetch(path, options, { ...retried, rate: true });
  }
  if (!res.ok) throw new SpotifyError(res.status, `Spotify API returned ${res.status}`);
  if (options.method === 'DELETE') return undefined;
  return res.json();
}

export async function searchAlbums(query: string, limit = 10): Promise<SpotifyAlbum[]> {
  const key = `search:${limit}:${query}`;
  const cached = cacheGet<SpotifyAlbum[]>(key);
  if (cached) return cached;
  const data = (await spotifyFetch(
    `/search?q=${encodeURIComponent(query)}&type=album&limit=${limit}`
  )) as { albums?: { items?: SpotifyAlbum[] } };
  const items = data.albums?.items ?? [];
  cacheSet(key, items, items.length === 0 ? EMPTY_SEARCH_TTL_MS : SEARCH_TTL_MS);
  return items;
}

// Follow the pagination cursor only if it genuinely points back at the
// Spotify API — anything else would end up concatenated into our request URL.
function nextPagePath(next: string | null): string | null {
  if (!next) return null;
  let url: URL;
  try {
    url = new URL(next);
  } catch {
    return null;
  }
  if (url.origin !== 'https://api.spotify.com' || !url.pathname.startsWith('/v1/')) return null;
  return url.pathname.slice('/v1'.length) + url.search;
}

export async function getAlbumTracks(albumId: string): Promise<SpotifyAlbumTrack[]> {
  const key = `tracks:${albumId}`;
  const cached = cacheGet<SpotifyAlbumTrack[]>(key);
  if (cached) return cached;
  const tracks: SpotifyAlbumTrack[] = [];
  let path: string | null = `/albums/${encodeURIComponent(albumId)}/tracks?limit=50`;
  while (path) {
    const data = (await spotifyFetch(path)) as {
      items: SpotifyAlbumTrack[];
      next: string | null;
    };
    tracks.push(...data.items);
    path = nextPagePath(data.next);
  }
  cacheSet(key, tracks, ALBUM_TRACKS_TTL_MS);
  return tracks;
}

export async function createPlaylist(
  name: string,
  description: string
): Promise<{ id: string; url: string }> {
  // POST /me/playlists, not /users/{id}/playlists — the latter is 403 for
  // development-mode apps even with the right scopes (verified empirically).
  const data = (await spotifyFetch('/me/playlists', {
    method: 'POST',
    asUser: true,
    body: { name, description, public: true },
  })) as { id: string; external_urls: { spotify: string } };
  return { id: data.id, url: data.external_urls.spotify };
}

export async function addTracksToPlaylist(playlistId: string, trackIds: string[]): Promise<void> {
  for (const batch of chunk(trackIds, 100)) {
    // /items, not the legacy /tracks — newer apps get 403 on /tracks
    // (verified empirically; playlist objects also link /items).
    await spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      method: 'POST',
      asUser: true,
      body: { uris: batch.map((id) => `spotify:track:${id}`) },
    });
  }
}

// Spotify has no true delete: the owner unfollowing a playlist removes it
// from the account, which is the documented way to "delete" one.
export async function unfollowPlaylist(playlistId: string): Promise<void> {
  await spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}/followers`, {
    method: 'DELETE',
    asUser: true,
  });
}

export async function getTrackPopularities(ids: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const batch of chunk(ids, 50)) {
    const data = (await spotifyFetch(`/tracks?ids=${batch.map(encodeURIComponent).join(',')}`)) as {
      tracks: ({ id: string; popularity?: number } | null)[];
    };
    for (const t of data.tracks ?? []) {
      if (t) map.set(t.id, t.popularity ?? 0);
    }
  }
  return map;
}
