import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/spotify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spotify')>();
  return { ...actual, createPlaylist: vi.fn(), addTracksToPlaylist: vi.fn() };
});

import { POST } from '@/app/api/spotify/playlist/route';
import { addTracksToPlaylist, createPlaylist, SpotifyError } from '@/lib/spotify';

function request(body: unknown): Request {
  return new Request('http://localhost/api/spotify/playlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const tracks = [
  { trackId: 't1', gameName: 'Hades' },
  { trackId: 't2', gameName: 'Celeste' },
];

beforeEach(() => {
  process.env.SPOTIFY_REFRESH_TOKEN = 'refresh-token';
  vi.mocked(createPlaylist)
    .mockReset()
    .mockResolvedValue({ id: 'p1', url: 'https://open.spotify.com/playlist/p1' });
  vi.mocked(addTracksToPlaylist).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  delete process.env.SPOTIFY_REFRESH_TOKEN;
});

describe('POST /api/spotify/playlist', () => {
  it('creates a playlist from the tracks and returns its url and name', async () => {
    const res = await POST(request({ tracks }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.url).toBe('https://open.spotify.com/playlist/p1');
    expect(data.name).toMatch(/^Game soundtracks — /);
    expect(vi.mocked(addTracksToPlaylist)).toHaveBeenCalledWith('p1', ['t1', 't2']);
  });

  it('400s on missing, empty, or malformed tracks', async () => {
    expect((await POST(request({}))).status).toBe(400);
    expect((await POST(request({ tracks: [] }))).status).toBe(400);
    expect((await POST(request({ tracks: [{ gameName: 'Hades' }] }))).status).toBe(400);
  });

  it('400s on more than 1000 tracks', async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ trackId: `t${i}`, gameName: 'G' }));
    expect((await POST(request({ tracks: many }))).status).toBe(400);
  });

  it('501s with setup instructions when the bot account is not connected', async () => {
    delete process.env.SPOTIFY_REFRESH_TOKEN;
    const res = await POST(request({ tracks }));
    expect(res.status).toBe(501);
    expect((await res.json()).error).toMatch(/SPOTIFY_REFRESH_TOKEN/);
    expect(vi.mocked(createPlaylist)).not.toHaveBeenCalled();
  });

  it('502s when Spotify rejects the request', async () => {
    vi.mocked(createPlaylist).mockRejectedValue(new SpotifyError(403, 'Spotify API returned 403'));
    const res = await POST(request({ tracks }));
    expect(res.status).toBe(502);
  });
});
