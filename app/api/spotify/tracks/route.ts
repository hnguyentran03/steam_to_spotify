import { NextResponse } from 'next/server';
import { getAlbumTracks, getTrackPopularities, SPOTIFY_ID, SpotifyError } from '@/lib/spotify';
import type { Track, TracksPerGame } from '@/lib/types';

export const maxDuration = 60;

const MAX_SELECTIONS = 10;
const MODES: TracksPerGame[] = ['one', 'top5', 'all'];

interface Selection {
  gameName: string;
  albumId: string;
  albumName: string;
}

// Spotify denies the batch /tracks endpoint (and omits popularity) for apps
// created under its post-Nov-2024 development-mode restrictions. Fall back to
// album order in that case instead of failing the whole request.
async function getTrackPopularitiesOrNull(ids: string[]): Promise<Map<string, number> | null> {
  try {
    return await getTrackPopularities(ids);
  } catch (err) {
    if (err instanceof SpotifyError && err.status === 403) {
      console.warn('Spotify popularity lookup forbidden (403); using album order');
      return null;
    }
    throw err;
  }
}

function isSelection(x: unknown): x is Selection {
  const s = x as Selection;
  return (
    typeof s?.gameName === 'string' &&
    typeof s?.albumId === 'string' &&
    SPOTIFY_ID.test(s.albumId) &&
    typeof s?.albumName === 'string'
  );
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { selections, mode } = (body ?? {}) as { selections?: unknown; mode?: unknown };
  if (!MODES.includes(mode as TracksPerGame)) {
    return NextResponse.json({ error: `mode must be one of ${MODES.join(', ')}` }, { status: 400 });
  }
  if (
    !Array.isArray(selections) ||
    selections.length === 0 ||
    selections.length > MAX_SELECTIONS ||
    !selections.every(isSelection)
  ) {
    return NextResponse.json(
      { error: `selections must contain 1-${MAX_SELECTIONS} valid entries` },
      { status: 400 }
    );
  }

  // Degrade per selection (like the match route): one bad album shouldn't
  // throw away tracks already fetched for the others.
  const tracks: Track[] = [];
  const failed = new Set<string>();
  for (const sel of selections) {
    try {
      const items = await getAlbumTracks(sel.albumId);
      let chosen = items;
      if (mode !== 'all') {
        const pop = await getTrackPopularitiesOrNull(items.map((t) => t.id));
        chosen = pop
          ? [...items].sort((a, b) => (pop.get(b.id) ?? 0) - (pop.get(a.id) ?? 0))
          : items;
        chosen = chosen.slice(0, mode === 'one' ? 1 : 5);
      }
      tracks.push(
        ...chosen.map((t) => ({
          trackId: t.id,
          name: t.name,
          artistNames: t.artists.map((a) => a.name),
          albumName: sel.albumName,
          gameName: sel.gameName,
          durationMs: t.duration_ms,
          spotifyUrl: t.external_urls.spotify,
        }))
      );
    } catch (err) {
      console.error(`tracks fetch failed for "${sel.gameName}" (${sel.albumId}):`, err);
      failed.add(sel.gameName);
    }
  }
  if (tracks.length === 0 && failed.size > 0) {
    return NextResponse.json(
      { error: 'Spotify is having trouble fetching tracks. Try again.' },
      { status: 502 }
    );
  }
  return NextResponse.json({ tracks, failed: [...failed] });
}
