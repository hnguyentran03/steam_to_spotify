import { NextResponse } from 'next/server';
import { rankAlbums } from '@/lib/matcher';
import { normalizeGameName } from '@/lib/normalize';
import { searchAlbums } from '@/lib/spotify';
import type { GameMatch } from '@/lib/types';

export const maxDuration = 60;

const MAX_GAMES = 10;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const games = (body as { games?: unknown })?.games;
  if (!Array.isArray(games) || games.some((g) => typeof g !== 'string')) {
    return NextResponse.json({ error: 'games must be an array of strings' }, { status: 400 });
  }
  if (games.length === 0 || games.length > MAX_GAMES) {
    return NextResponse.json({ error: `games must contain 1-${MAX_GAMES} names` }, { status: 400 });
  }

  const results: GameMatch[] = [];
  for (const gameName of games as string[]) {
    try {
      const q = normalizeGameName(gameName);
      const [primary, secondary] = await Promise.all([
        searchAlbums(`${q} original soundtrack`),
        searchAlbums(`${q} soundtrack`),
      ]);
      results.push({ gameName, candidates: rankAlbums(gameName, [...primary, ...secondary]) });
    } catch (err) {
      console.error(`match failed for "${gameName}":`, err);
      results.push({ gameName, candidates: [], error: true });
    }
  }
  return NextResponse.json({ results });
}
