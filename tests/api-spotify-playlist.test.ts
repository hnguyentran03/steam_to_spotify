import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/spotify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spotify')>();
  return {
    ...actual,
    createPlaylist: vi.fn(),
    addTracksToPlaylist: vi.fn(),
    unfollowPlaylist: vi.fn(),
  };
});

import { DELETE, POST } from '@/app/api/spotify/playlist/route';
import { clearRateLimits } from '@/lib/rate-limit';
import { addTracksToPlaylist, createPlaylist, SpotifyError, unfollowPlaylist } from '@/lib/spotify';
import { mintDeleteToken } from '@/lib/delete-token';

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/spotify/playlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function deleteRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/spotify/playlist', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const tracks = [
  { trackId: 't1', gameName: 'Hades' },
  { trackId: 't2', gameName: 'Celeste' },
];

beforeEach(() => {
  clearRateLimits();
  // The route logs expected failures; keep test output quiet.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  process.env.SPOTIFY_REFRESH_TOKEN = 'refresh-token';
  process.env.SPOTIFY_CLIENT_SECRET = 'test-secret';
  vi.mocked(createPlaylist)
    .mockReset()
    .mockResolvedValue({ id: 'p1', url: 'https://open.spotify.com/playlist/p1' });
  vi.mocked(addTracksToPlaylist).mockReset().mockResolvedValue(undefined);
  vi.mocked(unfollowPlaylist).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
  delete process.env.SPOTIFY_REFRESH_TOKEN;
  delete process.env.SPOTIFY_CLIENT_SECRET;
});

describe('POST /api/spotify/playlist', () => {
  it('creates a playlist from the tracks and returns its url and name', async () => {
    const res = await POST(request({ tracks }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.url).toBe('https://open.spotify.com/playlist/p1');
    expect(data.name).toMatch(/^Game soundtracks — /);
    expect(data.deleteToken).toBe(mintDeleteToken('p1'));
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

  it('400s on track ids that are not plain Spotify ids', async () => {
    const bad = [{ trackId: '../playlists/p1/items', gameName: 'Hades' }];
    expect((await POST(request({ tracks: bad }))).status).toBe(400);
  });

  it('400s on over-long game names or ones with control characters', async () => {
    const long = [{ trackId: 't1', gameName: 'x'.repeat(201) }];
    expect((await POST(request({ tracks: long }))).status).toBe(400);
    const ctrl = [{ trackId: 't1', gameName: 'Ha\u0000des' }];
    expect((await POST(request({ tracks: ctrl }))).status).toBe(400);
  });

  it('403s on cross-origin requests without touching Spotify', async () => {
    const res = await POST(request({ tracks }, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(vi.mocked(createPlaylist)).not.toHaveBeenCalled();
  });

  it('allows same-origin requests', async () => {
    expect((await POST(request({ tracks }, { origin: 'http://localhost' }))).status).toBe(200);
  });

  it('allows same-origin requests behind a proxy that rewrites the host', async () => {
    // Amplify/CloudFront forwards to next start on an internal host; the public
    // hostname only survives in x-forwarded-host.
    const res = await POST(
      new Request('http://localhost:3000/api/spotify/playlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'https://main.example.amplifyapp.com',
          'x-forwarded-host': 'main.example.amplifyapp.com',
        },
        body: JSON.stringify({ tracks }),
      })
    );
    expect(res.status).toBe(200);
  });

  it('429s after too many playlists from one IP, without touching Spotify', async () => {
    const from = (ip: string) => request({ tracks }, { 'x-forwarded-for': ip });
    for (let i = 0; i < 5; i++) {
      expect((await POST(from('203.0.113.9'))).status).toBe(200);
    }
    vi.mocked(createPlaylist).mockClear();
    expect((await POST(from('203.0.113.9'))).status).toBe(429);
    expect(vi.mocked(createPlaylist)).not.toHaveBeenCalled();
    // The limit is per IP, not global.
    expect((await POST(from('198.51.100.7'))).status).toBe(200);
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

describe('DELETE /api/spotify/playlist', () => {
  it('unfollows the playlist for a valid token', async () => {
    const res = await DELETE(deleteRequest({ token: mintDeleteToken('p1') }));
    expect(res.status).toBe(200);
    expect(vi.mocked(unfollowPlaylist)).toHaveBeenCalledWith('p1');
  });

  it('403s on an invalid token without touching Spotify', async () => {
    const res = await DELETE(deleteRequest({ token: 'p1.deadbeef' }));
    expect(res.status).toBe(403);
    expect(vi.mocked(unfollowPlaylist)).not.toHaveBeenCalled();
  });

  it('400s on a missing token', async () => {
    expect((await DELETE(deleteRequest({}))).status).toBe(400);
  });

  it('403s on cross-origin requests', async () => {
    const res = await DELETE(
      deleteRequest({ token: mintDeleteToken('p1') }, { origin: 'https://evil.example' })
    );
    expect(res.status).toBe(403);
    expect(vi.mocked(unfollowPlaylist)).not.toHaveBeenCalled();
  });

  it('501s when the bot account is not connected', async () => {
    delete process.env.SPOTIFY_REFRESH_TOKEN;
    expect((await DELETE(deleteRequest({ token: mintDeleteToken('p1') }))).status).toBe(501);
  });

  it('502s when Spotify rejects the unfollow', async () => {
    vi.mocked(unfollowPlaylist).mockRejectedValue(new SpotifyError(500, 'boom'));
    expect((await DELETE(deleteRequest({ token: mintDeleteToken('p1') }))).status).toBe(502);
  });

  it('rate-limits deletes in their own bucket', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await DELETE(deleteRequest({ token: mintDeleteToken('p1') }))).status).toBe(200);
    }
    expect((await DELETE(deleteRequest({ token: mintDeleteToken('p1') }))).status).toBe(429);
    // Creation still allowed — separate bucket.
    expect((await POST(request({ tracks }))).status).toBe(200);
  });
});
