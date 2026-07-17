import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/spotify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spotify')>();
  return { ...actual, searchAlbums: vi.fn() };
});

import { POST } from '@/app/api/spotify/match/route';
import { GET } from '@/app/api/spotify/search/route';
import { searchAlbums, type SpotifyAlbum } from '@/lib/spotify';

function album(name: string, id: string): SpotifyAlbum {
  return {
    id,
    name,
    album_type: 'album',
    artists: [{ name: 'Composer' }],
    images: [],
    external_urls: { spotify: `https://open.spotify.com/album/${id}` },
  };
}

function matchRequest(body: unknown): Request {
  return new Request('http://localhost/api/spotify/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.mocked(searchAlbums).mockReset();
  // The route logs expected failures; keep test output quiet.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
});

describe('POST /api/spotify/match', () => {
  it('returns ranked candidates per game', async () => {
    vi.mocked(searchAlbums).mockResolvedValue([album('Hades Original Soundtrack', 'a1')]);
    const res = await POST(matchRequest({ games: ['Hades'] }));
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(1);
    expect(results[0].gameName).toBe('Hades');
    expect(results[0].candidates[0].albumId).toBe('a1');
    // two queries per game: "<name> original soundtrack" and "<name> soundtrack"
    expect(vi.mocked(searchAlbums)).toHaveBeenCalledTimes(2);
  });

  it('normalizes the game name in search queries but echoes the original', async () => {
    vi.mocked(searchAlbums).mockResolvedValue([]);
    const res = await POST(matchRequest({ games: ['Dark Souls: Remastered'] }));
    const { results } = await res.json();
    expect(results[0].gameName).toBe('Dark Souls: Remastered');
    expect(vi.mocked(searchAlbums)).toHaveBeenCalledWith('Dark Souls original soundtrack');
  });

  it('marks a game as error without failing the batch', async () => {
    vi.mocked(searchAlbums)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue([album('Celeste Original Soundtrack', 'c1')]);
    const res = await POST(matchRequest({ games: ['Hades', 'Celeste'] }));
    const { results } = await res.json();
    expect(results[0]).toMatchObject({ gameName: 'Hades', candidates: [], error: true });
    expect(results[1].candidates[0].albumId).toBe('c1');
  });

  it('400s on non-array body', async () => {
    expect((await POST(matchRequest({ games: 'Hades' }))).status).toBe(400);
  });

  it('400s on more than 10 games', async () => {
    const games = Array.from({ length: 11 }, (_, i) => `Game ${i}`);
    expect((await POST(matchRequest({ games }))).status).toBe(400);
  });
});

describe('GET /api/spotify/search', () => {
  it('returns raw candidates for a manual query', async () => {
    vi.mocked(searchAlbums).mockResolvedValue([album('Some Album', 's1')]);
    const res = await GET(new Request('http://localhost/api/spotify/search?q=some%20album'));
    expect(res.status).toBe(200);
    const { candidates } = await res.json();
    expect(candidates[0]).toMatchObject({ albumId: 's1', score: 0 });
  });

  it('400s without q', async () => {
    expect((await GET(new Request('http://localhost/api/spotify/search'))).status).toBe(400);
  });
});
