import { NextResponse } from 'next/server';
import { toCandidate } from '@/lib/matcher';
import { searchAlbums } from '@/lib/spotify';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q');
  if (!q || q.trim() === '') {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }
  try {
    const albums = await searchAlbums(q.trim(), 8);
    return NextResponse.json({ candidates: albums.map((a) => toCandidate(a, 0)) });
  } catch (err) {
    console.error('manual search failed:', err);
    return NextResponse.json({ error: 'Spotify search failed. Try again.' }, { status: 502 });
  }
}
