import { describe, expect, it } from 'vitest';
import { formatTrackList, trackListExport } from '@/lib/delivery/track-list-export';
import type { Track } from '@/lib/types';

function track(name: string, gameName: string, id = name): Track {
  return {
    trackId: id,
    name,
    artistNames: ['Composer A', 'Composer B'],
    albumName: `${gameName} OST`,
    gameName,
    durationMs: 60000,
    spotifyUrl: `https://open.spotify.com/track/${id}`,
  };
}

describe('formatTrackList', () => {
  it('groups by game with numbered tracks and links', () => {
    const text = formatTrackList([
      track('Main Theme', 'Hades'),
      track('Boss Fight', 'Hades'),
      track('Resurrections', 'Celeste'),
    ]);
    expect(text).toBe(
      [
        '== Hades ==',
        '1. Main Theme — Composer A, Composer B — https://open.spotify.com/track/Main Theme',
        '2. Boss Fight — Composer A, Composer B — https://open.spotify.com/track/Boss Fight',
        '',
        '== Celeste ==',
        '1. Resurrections — Composer A, Composer B — https://open.spotify.com/track/Resurrections',
      ].join('\n')
    );
  });

  it('returns empty string for no tracks', () => {
    expect(formatTrackList([])).toBe('');
  });
});

describe('trackListExport', () => {
  it('implements PlaylistDelivery', async () => {
    const result = await trackListExport.deliver([track('Main Theme', 'Hades')]);
    expect(result.kind).toBe('tracklist');
    expect(result.text).toContain('== Hades ==');
  });
});
