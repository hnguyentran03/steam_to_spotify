import { NextResponse } from 'next/server';
import { getAlbumTracks, getTrackPopularities } from '@/lib/spotify';
import type { Track, TracksPerGame } from '@/lib/types';

export const maxDuration = 60;

const MAX_SELECTIONS = 10;
const MODES: TracksPerGame[] = ['one', 'top5', 'all'];

interface Selection {
  gameName: string;
  albumId: string;
  albumName: string;
}

function isSelection(x: unknown): x is Selection {
  const s = x as Selection;
  return (
    typeof s?.gameName === 'string' &&
    typeof s?.albumId === 'string' &&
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

  const tracks: Track[] = [];
  try {
    for (const sel of selections) {
      const items = await getAlbumTracks(sel.albumId);
      let chosen = items;
      if (mode !== 'all') {
        const pop = await getTrackPopularities(items.map((t) => t.id));
        chosen = [...items]
          .sort((a, b) => (pop.get(b.id) ?? 0) - (pop.get(a.id) ?? 0))
          .slice(0, mode === 'one' ? 1 : 5);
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
    }
  } catch (err) {
    console.error('tracks route failed:', err);
    return NextResponse.json(
      { error: 'Spotify is having trouble fetching tracks. Try again.' },
      { status: 502 }
    );
  }
  return NextResponse.json({ tracks });
}
