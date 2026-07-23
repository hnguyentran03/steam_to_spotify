import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/spotify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spotify')>();
  return { ...actual, createPlaylist: vi.fn(), addTracksToPlaylist: vi.fn() };
});

import {
  playlistDescription,
  playlistName,
  spotifyPlaylist,
} from '@/lib/delivery/spotify-playlist';
import { addTracksToPlaylist, createPlaylist } from '@/lib/spotify';
import type { Track } from '@/lib/types';

function track(id: string, gameName: string): Track {
  return {
    trackId: id,
    name: `Track ${id}`,
    artistNames: ['Composer'],
    albumName: `${gameName} OST`,
    gameName,
    durationMs: 60000,
    spotifyUrl: `https://open.spotify.com/track/${id}`,
  };
}

beforeEach(() => {
  vi.mocked(createPlaylist)
    .mockReset()
    .mockResolvedValue({ id: 'p1', url: 'https://open.spotify.com/playlist/p1' });
  vi.mocked(addTracksToPlaylist).mockReset().mockResolvedValue(undefined);
});

describe('spotifyPlaylist delivery', () => {
  it('creates a playlist and adds every track to it', async () => {
    const result = await spotifyPlaylist.deliver([
      track('t1', 'Hades'),
      track('t2', 'Hades'),
      track('t3', 'Celeste'),
    ]);
    expect(result.kind).toBe('playlist');
    expect(result.id).toBe('p1');
    expect(result.url).toBe('https://open.spotify.com/playlist/p1');
    expect(result.name).toMatch(/^Game soundtracks — /);
    expect(vi.mocked(createPlaylist)).toHaveBeenCalledWith(
      result.name,
      expect.stringContaining('Hades, Celeste')
    );
    expect(vi.mocked(addTracksToPlaylist)).toHaveBeenCalledWith('p1', ['t1', 't2', 't3']);
  });

  it('deduplicates track ids that appear on multiple albums', async () => {
    await spotifyPlaylist.deliver([track('t1', 'Hades'), track('t1', 'Hades')]);
    expect(vi.mocked(addTracksToPlaylist)).toHaveBeenCalledWith('p1', ['t1']);
  });
});

describe('playlistName', () => {
  it('includes a readable date', () => {
    expect(playlistName(new Date('2026-07-16T12:00:00Z'))).toBe('Game soundtracks — Jul 16, 2026');
  });
});

describe('playlistDescription', () => {
  it('lists the games', () => {
    const desc = playlistDescription([track('t1', 'Hades'), track('t2', 'Celeste')]);
    expect(desc).toContain('Hades, Celeste');
  });

  it('never exceeds the 300-character Spotify limit', () => {
    const tracks = Array.from({ length: 40 }, (_, i) =>
      track(`t${i}`, `A Very Long Game Title Number ${i}`)
    );
    expect(playlistDescription(tracks).length).toBeLessThanOrEqual(300);
  });
});
