import { normalizeGameName } from './normalize';
import type { SpotifyAlbum } from './spotify';
import type { AlbumCandidate } from './types';

export const CONFIDENCE_FLOOR = 40;
export const CONFIDENT = 60;

const DISQUALIFIER =
  /\b(tribute|covers?|piano|lullab(?:y|ies)|8[\s-]?bit|karaoke|made famous by|in the style of)\b/i;
// "sound[\s-]?track" because official releases spell it both ways
// (e.g. FromSoftware's "ELDEN RING ORIGINAL SOUND TRACK").
const STRONG_KEYWORD = /\b(original|official) ((video )?game )?sound[\s-]?track\b/i;
const WEAK_KEYWORD = /\b(sound[\s-]?track|ost|original score|music from)\b/i;

// Title tokens that don't distinguish one release from another. Anything else
// beyond the game's own tokens (sequel names, "Vol. 5", mod names) drags the
// score down so the exact-title album ranks first.
const NOISE_TOKENS = new Set([
  'original', 'official', 'game', 'video', 'soundtrack', 'sound', 'track',
  'ost', 'score', 'music', 'from', 'the', 'a', 'an', 'of', 'and',
]);
const EXTRA_TOKEN_PENALTY = 10;
const MAX_EXTRA_PENALTY = 30;
const MAX_CANDIDATES = 5;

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

  const gameSet = new Set(gameTokens);
  const extras = titleTokens.filter((t) => !gameSet.has(t) && !NOISE_TOKENS.has(t)).length;
  score -= Math.min(extras * EXTRA_TOKEN_PENALTY, MAX_EXTRA_PENALTY);
  return Math.max(score, 0);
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
  return candidates.sort((a, b) => b.score - a.score).slice(0, MAX_CANDIDATES);
}
