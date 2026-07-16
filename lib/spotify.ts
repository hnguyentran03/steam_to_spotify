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

export function clearTokenCache(): void {
  cachedToken = null;
}

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 30_000) return cachedToken.value;
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new SpotifyError(500, 'Spotify credentials are not configured');

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new SpotifyError(res.status, 'Failed to obtain Spotify token');
  const data = await res.json();
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cachedToken.value;
}

async function spotifyFetch(path: string, retried = false): Promise<unknown> {
  const token = await getToken();
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 401 && !retried) {
    cachedToken = null;
    return spotifyFetch(path, true);
  }
  if (res.status === 429 && !retried) {
    const raw = res.headers.get('Retry-After');
    const parsed = raw === null ? 1 : Number(raw);
    const seconds = Math.min(Number.isFinite(parsed) ? Math.max(parsed, 0) : 1, 10);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    return spotifyFetch(path, true);
  }
  if (!res.ok) throw new SpotifyError(res.status, `Spotify API returned ${res.status}`);
  return res.json();
}

export async function searchAlbums(query: string, limit = 10): Promise<SpotifyAlbum[]> {
  const data = (await spotifyFetch(
    `/search?q=${encodeURIComponent(query)}&type=album&limit=${limit}`
  )) as { albums?: { items?: SpotifyAlbum[] } };
  return data.albums?.items ?? [];
}

export async function getAlbumTracks(albumId: string): Promise<SpotifyAlbumTrack[]> {
  const tracks: SpotifyAlbumTrack[] = [];
  let path: string | null = `/albums/${albumId}/tracks?limit=50`;
  while (path) {
    const data = (await spotifyFetch(path)) as {
      items: SpotifyAlbumTrack[];
      next: string | null;
    };
    tracks.push(...data.items);
    path = data.next ? data.next.replace('https://api.spotify.com/v1', '') : null;
  }
  return tracks;
}

export async function getTrackPopularities(ids: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = (await spotifyFetch(`/tracks?ids=${chunk.join(',')}`)) as {
      tracks: ({ id: string; popularity?: number } | null)[];
    };
    for (const t of data.tracks ?? []) {
      if (t) map.set(t.id, t.popularity ?? 0);
    }
  }
  return map;
}
