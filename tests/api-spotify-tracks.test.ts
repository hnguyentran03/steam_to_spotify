import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/spotify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spotify')>();
  return { ...actual, getAlbumTracks: vi.fn(), getTrackPopularities: vi.fn() };
});

import { POST } from '@/app/api/spotify/tracks/route';
import { getAlbumTracks, getTrackPopularities, SpotifyError } from '@/lib/spotify';

const albumTracks = [
  { id: 't1', name: 'Quiet Intro', duration_ms: 60000, artists: [{ name: 'Composer' }], external_urls: { spotify: 'https://open.spotify.com/track/t1' } },
  { id: 't2', name: 'Main Theme', duration_ms: 120000, artists: [{ name: 'Composer' }], external_urls: { spotify: 'https://open.spotify.com/track/t2' } },
  { id: 't3', name: 'Boss Fight', duration_ms: 90000, artists: [{ name: 'Composer' }], external_urls: { spotify: 'https://open.spotify.com/track/t3' } },
];

function request(body: unknown): Request {
  return new Request('http://localhost/api/spotify/tracks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const selection = { gameName: 'Hades', albumId: 'a1', albumName: 'Hades OST' };

beforeEach(() => {
  vi.mocked(getAlbumTracks).mockReset().mockResolvedValue(albumTracks);
  vi.mocked(getTrackPopularities)
    .mockReset()
    .mockResolvedValue(new Map([['t1', 10], ['t2', 90], ['t3', 50]]));
  // The route logs expected failures and fallbacks; keep test output quiet.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
  vi.mocked(console.warn).mockRestore();
});

describe('POST /api/spotify/tracks', () => {
  it("mode 'all' returns every track in album order without popularity lookups", async () => {
    const res = await POST(request({ selections: [selection], mode: 'all' }));
    const { tracks } = await res.json();
    expect(tracks.map((t: { trackId: string }) => t.trackId)).toEqual(['t1', 't2', 't3']);
    expect(vi.mocked(getTrackPopularities)).not.toHaveBeenCalled();
  });

  it("mode 'one' returns the most popular track", async () => {
    const res = await POST(request({ selections: [selection], mode: 'one' }));
    const { tracks } = await res.json();
    expect(tracks.map((t: { trackId: string }) => t.trackId)).toEqual(['t2']);
  });

  it("mode 'top5' sorts by popularity and caps at 5", async () => {
    const res = await POST(request({ selections: [selection], mode: 'top5' }));
    const { tracks } = await res.json();
    expect(tracks.map((t: { trackId: string }) => t.trackId)).toEqual(['t2', 't3', 't1']);
  });

  it('attaches game and album metadata to each track', async () => {
    const res = await POST(request({ selections: [selection], mode: 'one' }));
    const { tracks } = await res.json();
    expect(tracks[0]).toEqual({
      trackId: 't2',
      name: 'Main Theme',
      artistNames: ['Composer'],
      albumName: 'Hades OST',
      gameName: 'Hades',
      durationMs: 120000,
      spotifyUrl: 'https://open.spotify.com/track/t2',
    });
  });

  it('supports multiple albums for the same game (base OST + DLC)', async () => {
    const selections = [
      { gameName: 'ELDEN RING', albumId: 'base', albumName: 'ELDEN RING ORIGINAL SOUND TRACK' },
      { gameName: 'ELDEN RING', albumId: 'dlc', albumName: 'SHADOW OF THE ERDTREE ORIGINAL SOUND TRACK' },
    ];
    const res = await POST(request({ selections, mode: 'one' }));
    const { tracks } = await res.json();
    expect(vi.mocked(getAlbumTracks)).toHaveBeenCalledWith('base');
    expect(vi.mocked(getAlbumTracks)).toHaveBeenCalledWith('dlc');
    expect(tracks).toHaveLength(2);
    expect(tracks.map((t: { albumName: string }) => t.albumName)).toEqual([
      'ELDEN RING ORIGINAL SOUND TRACK',
      'SHADOW OF THE ERDTREE ORIGINAL SOUND TRACK',
    ]);
    expect(tracks.every((t: { gameName: string }) => t.gameName === 'ELDEN RING')).toBe(true);
  });

  it('400s on invalid mode', async () => {
    expect((await POST(request({ selections: [selection], mode: 'two' }))).status).toBe(400);
  });

  it('400s on missing selections', async () => {
    expect((await POST(request({ mode: 'all' }))).status).toBe(400);
  });

  it('400s on album ids that are not plain Spotify ids', async () => {
    const bad = { ...selection, albumId: 'a1/tracks?x=' };
    const res = await POST(request({ selections: [bad], mode: 'all' }));
    expect(res.status).toBe(400);
    expect(vi.mocked(getAlbumTracks)).not.toHaveBeenCalled();
  });

  it('400s on more than 10 selections', async () => {
    const selections = Array.from({ length: 11 }, (_, i) => ({ ...selection, albumId: `a${i}` }));
    expect((await POST(request({ selections, mode: 'all' }))).status).toBe(400);
  });

  it("falls back to album order when Spotify forbids popularity lookups (403)", async () => {
    vi.mocked(getTrackPopularities).mockRejectedValue(new SpotifyError(403, 'Spotify API returned 403'));
    const res = await POST(request({ selections: [selection], mode: 'top5' }));
    expect(res.status).toBe(200);
    const { tracks } = await res.json();
    expect(tracks.map((t: { trackId: string }) => t.trackId)).toEqual(['t1', 't2', 't3']);
  });

  it("mode 'one' falls back to the first album track on 403", async () => {
    vi.mocked(getTrackPopularities).mockRejectedValue(new SpotifyError(403, 'Spotify API returned 403'));
    const res = await POST(request({ selections: [selection], mode: 'one' }));
    const { tracks } = await res.json();
    expect(tracks.map((t: { trackId: string }) => t.trackId)).toEqual(['t1']);
  });

  it('502s when Spotify fails for every selection', async () => {
    vi.mocked(getAlbumTracks).mockRejectedValue(new Error('boom'));
    expect((await POST(request({ selections: [selection], mode: 'all' }))).status).toBe(502);
  });

  it('skips a failing album but returns tracks for the rest, reporting the failed game', async () => {
    vi.mocked(getAlbumTracks).mockImplementation(async (albumId: string) => {
      if (albumId === 'bad') throw new Error('boom');
      return albumTracks;
    });
    const selections = [
      { gameName: 'Celeste', albumId: 'bad', albumName: 'Celeste OST' },
      selection,
    ];
    const res = await POST(request({ selections, mode: 'all' }));
    expect(res.status).toBe(200);
    const { tracks, failed } = await res.json();
    expect(tracks).toHaveLength(3);
    expect(tracks.every((t: { gameName: string }) => t.gameName === 'Hades')).toBe(true);
    expect(failed).toEqual(['Celeste']);
  });

  it('reports an empty failed list when every selection succeeds', async () => {
    const res = await POST(request({ selections: [selection], mode: 'all' }));
    expect((await res.json()).failed).toEqual([]);
  });
});
