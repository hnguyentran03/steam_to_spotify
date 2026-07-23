import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCache } from '@/lib/cache';
import {
  clearTokenCache,
  getAlbumTracks,
  getTrackPopularities,
  searchAlbums,
  SpotifyError,
  unfollowPlaylist,
} from '@/lib/spotify';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status < 400,
    status,
    headers: { get: (k: string) => headers[k] ?? null },
    json: async () => body,
  } as unknown as Response;
}

const TOKEN = { access_token: 'tok-1', token_type: 'Bearer', expires_in: 3600 };

beforeEach(() => {
  resetCache(':memory:');
  fetchMock.mockReset();
  clearTokenCache();
  vi.stubGlobal('fetch', fetchMock);
  process.env.SPOTIFY_CLIENT_ID = 'id';
  process.env.SPOTIFY_CLIENT_SECRET = 'secret';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('token handling', () => {
  it('fetches a token once and reuses it across calls', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [] } }))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [] } }));
    await searchAlbums('hades soundtrack');
    await searchAlbums('celeste soundtrack');
    const tokenCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('accounts.spotify.com')
    );
    expect(tokenCalls).toHaveLength(1);
  });

  it('refreshes the token and retries once on 401', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN)) // initial token
      .mockResolvedValueOnce(jsonResponse({}, 401)) // stale
      .mockResolvedValueOnce(jsonResponse({ ...TOKEN, access_token: 'tok-2' })) // refresh
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [] } })); // retry OK
    await expect(searchAlbums('hades')).resolves.toEqual([]);
  });

  it('retries once on 429 honoring Retry-After', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({}, 429, { 'Retry-After': '0' }))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [] } }));
    const start = Date.now();
    await expect(searchAlbums('hades')).resolves.toEqual([]);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(500);
  });

  it('recovers when the 401-refresh retry then hits a 429', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN)) // initial token
      .mockResolvedValueOnce(jsonResponse({}, 401)) // stale
      .mockResolvedValueOnce(jsonResponse({ ...TOKEN, access_token: 'tok-2' })) // refresh
      .mockResolvedValueOnce(jsonResponse({}, 429, { 'Retry-After': '0' })) // rate limited
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [] } })); // retry OK
    await expect(searchAlbums('hades')).resolves.toEqual([]);
  });

  it('throws SpotifyError on persistent failure', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({}, 500));
    await expect(searchAlbums('hades')).rejects.toBeInstanceOf(SpotifyError);
  });
});

describe('searchAlbums', () => {
  it('returns album items and encodes the query', async () => {
    const album = { id: 'a1', name: 'Hades OST', album_type: 'album', artists: [], images: [], external_urls: { spotify: '' } };
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [album] } }));
    const result = await searchAlbums('hades original soundtrack');
    expect(result).toEqual([album]);
    const searchUrl = String(fetchMock.mock.calls[1][0]);
    expect(searchUrl).toContain('type=album');
    expect(searchUrl).toContain(encodeURIComponent('hades original soundtrack'));
  });
});

describe('getAlbumTracks', () => {
  it('follows pagination', async () => {
    const t = (id: string) => ({ id, name: id, duration_ms: 1000, artists: [], external_urls: { spotify: '' } });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(
        jsonResponse({ items: [t('t1')], next: 'https://api.spotify.com/v1/albums/a1/tracks?offset=50&limit=50' })
      )
      .mockResolvedValueOnce(jsonResponse({ items: [t('t2')], next: null }));
    const tracks = await getAlbumTracks('a1');
    expect(tracks.map((x) => x.id)).toEqual(['t1', 't2']);
  });

  it('stops paginating when next is not an api.spotify.com URL', async () => {
    const t = (id: string) => ({ id, name: id, duration_ms: 1000, artists: [], external_urls: { spotify: '' } });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(
        jsonResponse({ items: [t('t1')], next: 'https://evil.example/v1/albums/a1/tracks?offset=50' })
      );
    const tracks = await getAlbumTracks('a1');
    expect(tracks.map((x) => x.id)).toEqual(['t1']);
    expect(fetchMock).toHaveBeenCalledTimes(2); // token + first page only
  });
});

describe('getTrackPopularities', () => {
  it('chunks ids by 50 and maps popularity', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `t${i}`);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(
        jsonResponse({ tracks: ids.slice(0, 50).map((id) => ({ id, popularity: 5 })) })
      )
      .mockResolvedValueOnce(
        jsonResponse({ tracks: ids.slice(50).map((id) => ({ id, popularity: 9 })) })
      );
    const map = await getTrackPopularities(ids);
    expect(map.size).toBe(60);
    expect(map.get('t0')).toBe(5);
    expect(map.get('t59')).toBe(9);
    const trackCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/tracks?ids='));
    expect(trackCalls).toHaveLength(2);
  });
});

describe('playlist creation (bot account)', () => {
  beforeEach(() => {
    process.env.SPOTIFY_REFRESH_TOKEN = 'refresh-token';
  });

  afterEach(() => {
    delete process.env.SPOTIFY_REFRESH_TOKEN;
  });

  it('creates a public playlist via the refresh-token grant and returns its url', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN)) // user token
      .mockResolvedValueOnce(
        jsonResponse({ id: 'p1', external_urls: { spotify: 'https://open.spotify.com/playlist/p1' } })
      );
    const { createPlaylist } = await import('@/lib/spotify');
    const result = await createPlaylist('My OSTs', 'desc');
    expect(result).toEqual({ id: 'p1', url: 'https://open.spotify.com/playlist/p1' });

    const tokenBody = String(fetchMock.mock.calls[0][1]?.body);
    expect(tokenBody).toContain('grant_type=refresh_token');
    expect(tokenBody).toContain('refresh_token=refresh-token');

    // /me/playlists, NOT /users/{id}/playlists (403 for dev-mode apps).
    const [createUrl, createInit] = fetchMock.mock.calls[1];
    expect(String(createUrl)).toContain('/me/playlists');
    expect(createInit?.method).toBe('POST');
    expect(JSON.parse(String(createInit?.body))).toEqual({
      name: 'My OSTs',
      description: 'desc',
      public: true,
    });
  });

  it('adds tracks as spotify uris in chunks of 100', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(TOKEN));
    fetchMock.mockResolvedValue(jsonResponse({ snapshot_id: 's' }));
    const { addTracksToPlaylist } = await import('@/lib/spotify');
    const ids = Array.from({ length: 101 }, (_, i) => `t${i}`);
    await addTracksToPlaylist('p1', ids);

    const posts = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/playlists/p1/items')
    );
    expect(posts).toHaveLength(2);
    const first = JSON.parse(String(posts[0][1]?.body)).uris;
    const second = JSON.parse(String(posts[1][1]?.body)).uris;
    expect(first).toHaveLength(100);
    expect(first[0]).toBe('spotify:track:t0');
    expect(second).toEqual(['spotify:track:t100']);
  });

  it('fails clearly when SPOTIFY_REFRESH_TOKEN is missing', async () => {
    delete process.env.SPOTIFY_REFRESH_TOKEN;
    const { createPlaylist } = await import('@/lib/spotify');
    await expect(createPlaylist('x', 'y')).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

const ALBUM = {
  id: 'a1',
  name: 'Hades Original Soundtrack',
  album_type: 'album',
  artists: [{ name: 'Darren Korb' }],
  images: [{ url: 'https://i.scdn.co/img', width: 640 }],
  external_urls: { spotify: 'https://open.spotify.com/album/a1' },
};

describe('search caching', () => {
  it('serves repeated searches from cache without refetching', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [ALBUM] } }));
    await expect(searchAlbums('hades soundtrack')).resolves.toEqual([ALBUM]);
    await expect(searchAlbums('hades soundtrack')).resolves.toEqual([ALBUM]);
    const searchCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/v1/search'));
    expect(searchCalls).toHaveLength(1);
  });

  it('caches empty results only for the short negative-cache window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-17T00:00:00Z'));
    fetchMock.mockImplementation(async (url: unknown) =>
      String(url).includes('accounts.spotify.com')
        ? jsonResponse(TOKEN)
        : jsonResponse({ albums: { items: [] } })
    );
    await searchAlbums('obscure game soundtrack');
    await searchAlbums('obscure game soundtrack'); // within 6h: served from cache
    vi.setSystemTime(new Date('2026-07-17T07:00:00Z')); // past the 6h TTL
    await searchAlbums('obscure game soundtrack'); // refetches
    const searchCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/v1/search'));
    expect(searchCalls).toHaveLength(2);
  });

  it('does not cache failed searches', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({}, 500))
      .mockResolvedValueOnce(jsonResponse({ albums: { items: [ALBUM] } }));
    await expect(searchAlbums('hades soundtrack')).rejects.toThrow(SpotifyError);
    await expect(searchAlbums('hades soundtrack')).resolves.toEqual([ALBUM]);
  });
});

describe('album tracks caching', () => {
  const TRACK = {
    id: 't1',
    name: 'No Escape',
    duration_ms: 123_000,
    artists: [{ name: 'Darren Korb' }],
    external_urls: { spotify: 'https://open.spotify.com/track/t1' },
  };

  it('serves repeated album track fetches from cache', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN))
      .mockResolvedValueOnce(jsonResponse({ items: [TRACK], next: null }));
    await expect(getAlbumTracks('abc123')).resolves.toEqual([TRACK]);
    await expect(getAlbumTracks('abc123')).resolves.toEqual([TRACK]);
    const trackCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/albums/'));
    expect(trackCalls).toHaveLength(1);
  });
});

describe('unfollowPlaylist', () => {
  it('DELETEs the followers endpoint as the bot account', async () => {
    process.env.SPOTIFY_REFRESH_TOKEN = 'refresh';
    fetchMock
      .mockResolvedValueOnce(jsonResponse(TOKEN)) // user-token refresh
      .mockResolvedValueOnce(jsonResponse(undefined)); // empty-body 200
    await unfollowPlaylist('p1');
    const [url, init] = fetchMock.mock.calls[1];
    expect(String(url)).toBe('https://api.spotify.com/v1/playlists/p1/followers');
    expect((init as RequestInit).method).toBe('DELETE');
    delete process.env.SPOTIFY_REFRESH_TOKEN;
  });
});
