import { normalizeGameName } from './normalize';
import type { SpotifyAlbum } from './spotify';
import type { AlbumCandidate } from './types';

export const CONFIDENCE_FLOOR = 40;
export const CONFIDENT = 60;

const DISQUALIFIER =
  /\b(tribute|covers?|piano|lullab(?:y|ies)|8[\s-]?bit|karaoke|made famous by|in the style of)\b/i;
const STRONG_KEYWORD = /\boriginal (game )?soundtrack\b|\bofficial (game )?soundtrack\b/i;
const WEAK_KEYWORD = /\b(soundtrack|ost|original score|music from)\b/i;

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function scoreAlbum(gameName: string, album: SpotifyAlbum): number {
  const artistBlob = album.artists.map((a) => a.name).join(' ');
  if (DISQUALIFIER.test(album.name) || DISQUALIFIER.test(artistBlob)) return 0;

  const gameTokens = tokens(normalizeGameName(gameName));
  const titleTokens = tokens(album.name);
  if (gameTokens.length === 0) return 0;

  let score = 0;
  if (` ${titleTokens.join(' ')} `.includes(` ${gameTokens.join(' ')} `)) {
    score += 50;
  } else {
    const titleSet = new Set(titleTokens);
    const overlap = gameTokens.filter((t) => titleSet.has(t)).length / gameTokens.length;
    if (overlap >= 0.8) score += 40;
    else return 0;
  }

  if (STRONG_KEYWORD.test(album.name)) score += 30;
  else if (WEAK_KEYWORD.test(album.name)) score += 20;

  if (album.album_type === 'album') score += 10;
  return score;
}

export function toCandidate(album: SpotifyAlbum, score: number): AlbumCandidate {
  return {
    albumId: album.id,
    albumName: album.name,
    artistNames: album.artists.map((a) => a.name),
    imageUrl: album.images[0]?.url ?? null,
    albumType: album.album_type,
    spotifyUrl: album.external_urls.spotify,
    score,
  };
}

export function rankAlbums(gameName: string, albums: SpotifyAlbum[]): AlbumCandidate[] {
  const seen = new Set<string>();
  const candidates: AlbumCandidate[] = [];
  for (const album of albums) {
    if (seen.has(album.id)) continue;
    seen.add(album.id);
    const score = scoreAlbum(gameName, album);
    if (score >= CONFIDENCE_FLOOR) candidates.push(toCandidate(album, score));
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, 3);
}
