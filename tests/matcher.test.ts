import { describe, expect, it } from 'vitest';
import { CONFIDENCE_FLOOR, CONFIDENT, rankAlbums, scoreAlbum } from '@/lib/matcher';
import type { SpotifyAlbum } from '@/lib/spotify';

function album(name: string, artist = 'Composer', album_type = 'album', id = name): SpotifyAlbum {
  return {
    id,
    name,
    album_type,
    artists: [{ name: artist }],
    images: [{ url: `https://img/${id}`, width: 300 }],
    external_urls: { spotify: `https://open.spotify.com/album/${id}` },
  };
}

describe('scoreAlbum', () => {
  it('scores an exact official OST as confident', () => {
    const score = scoreAlbum(
      'The Witcher 3: Wild Hunt',
      album('The Witcher 3: Wild Hunt Original Soundtrack')
    );
    expect(score).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('matches through edition suffixes on the game name', () => {
    const score = scoreAlbum(
      'The Witcher 3: Wild Hunt - Game of the Year Edition',
      album('The Witcher 3: Wild Hunt Original Soundtrack')
    );
    expect(score).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('disqualifies tribute albums', () => {
    expect(scoreAlbum('The Witcher 3', album('The Witcher 3 Tribute Album'))).toBe(0);
  });

  it('disqualifies piano covers by artist name', () => {
    expect(
      scoreAlbum('Celeste', album('Celeste Soundtrack', 'Piano Covers Deluxe'))
    ).toBe(0);
  });

  it('disqualifies 8-bit versions', () => {
    expect(scoreAlbum('Hades', album('Hades (8-Bit Versions)'))).toBe(0);
  });

  it('returns 0 when the title has nothing to do with the game', () => {
    expect(scoreAlbum('Hades', album('Wedding Party Hits'))).toBe(0);
  });

  it('is punctuation-insensitive on containment', () => {
    const score = scoreAlbum('NieR:Automata', album('NieR Automata Original Soundtrack'));
    expect(score).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('prefers strong keywords over weak ones', () => {
    const strong = scoreAlbum('Hades', album('Hades Original Soundtrack'));
    const weak = scoreAlbum('Hades', album('Hades OST'));
    const bare = scoreAlbum('Hades', album('Hades'));
    expect(strong).toBeGreaterThan(weak);
    expect(weak).toBeGreaterThan(bare);
  });

  it('does not match across word boundaries (Rust vs Trust Issues)', () => {
    expect(scoreAlbum('Rust', album('Trust Issues'))).toBe(0);
  });

  it("treats 'SOUND TRACK' spelled as two words as a strong keyword", () => {
    const score = scoreAlbum('ELDEN RING', album('ELDEN RING ORIGINAL SOUND TRACK'));
    expect(score).toBeGreaterThanOrEqual(CONFIDENT);
    expect(score).toBe(50 + 30 + 10);
  });

  it('ranks the exact-title OST above sequel/DLC albums that contain the game name', () => {
    const main = scoreAlbum('ELDEN RING', album('ELDEN RING ORIGINAL SOUND TRACK'));
    const sequel = scoreAlbum('ELDEN RING', album('ELDEN RING NIGHTREIGN Original Soundtrack'));
    const dlc = scoreAlbum('ELDEN RING', album('ELDEN RING SHADOW OF THE ERDTREE ORIGINAL SOUND TRACK'));
    expect(main).toBeGreaterThan(sequel);
    expect(sequel).toBeGreaterThan(dlc);
  });

  it('ranks the flagship album above numbered volumes', () => {
    const vol1 = scoreAlbum('Terraria', album('Terraria (Soundtrack)'));
    const vol5 = scoreAlbum('Terraria', album('Terraria, Vol. 5 (Original Soundtrack)'));
    expect(vol1).toBeGreaterThan(vol5);
  });

  it('pushes fan/mod albums with many extra tokens down toward the floor', () => {
    const mod = scoreAlbum('Terraria', album('Terraria Calamity Mod ALT Original Soundtrack (Vol 1)'));
    const vol5 = scoreAlbum('Terraria', album('Terraria, Vol. 5 (Original Soundtrack)'));
    expect(mod).toBeLessThan(vol5);
  });

  it('scores via the token-overlap branch when tokens are present but not contiguous', () => {
    const score = scoreAlbum(
      'The Witcher 3: Wild Hunt',
      album('Wild Hunt: The Witcher 3 Original Soundtrack')
    );
    expect(score).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR);
    expect(score).toBe(40 + 30 + 10);
  });
});

describe('rankAlbums', () => {
  it('sorts by score, drops sub-floor candidates, dedupes ids, caps at 5', () => {
    const albums = [
      album('Hades', 'X', 'album', 'bare'),
      album('Hades Original Soundtrack', 'Darren Korb', 'album', 'official'),
      album('Hades OST', 'Darren Korb', 'album', 'ost'),
      album('Hades Piano Collections', 'Tribute Band', 'album', 'piano'),
      album('Hades Original Soundtrack', 'Darren Korb', 'album', 'official'), // dupe id
      album('Hades OST Vol 2', 'Darren Korb', 'compilation', 'vol2'),
      album('Hades (Original Game Soundtrack)', 'Darren Korb', 'album', 'ogs'),
      album('Hades Original Score', 'Darren Korb', 'album', 'score'),
    ];
    const ranked = rankAlbums('Hades', albums);
    expect(ranked).toHaveLength(5);
    expect(ranked.find((c) => c.albumId === 'vol2')).toBeUndefined(); // lowest scorer cut by cap
    expect(ranked[0].albumId).toBe('official');
    expect(ranked.every((c) => c.score >= CONFIDENCE_FLOOR)).toBe(true);
    expect(ranked.filter((c) => c.albumId === 'official')).toHaveLength(1);
    expect(ranked.find((c) => c.albumId === 'piano')).toBeUndefined();
  });

  it('returns [] when nothing survives', () => {
    expect(rankAlbums('Hades', [album('Chill Beats to Study To')])).toEqual([]);
  });

  it('maps album fields onto AlbumCandidate', () => {
    const [c] = rankAlbums('Hades', [album('Hades Original Soundtrack', 'Darren Korb', 'album', 'a1')]);
    expect(c).toMatchObject({
      albumId: 'a1',
      albumName: 'Hades Original Soundtrack',
      artistNames: ['Darren Korb'],
      imageUrl: 'https://img/a1',
      albumType: 'album',
      spotifyUrl: 'https://open.spotify.com/album/a1',
    });
  });
});
