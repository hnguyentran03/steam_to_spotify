import { NextResponse } from 'next/server';
import { spotifyPlaylist } from '@/lib/delivery/spotify-playlist';
import { playlistBotConfigured, SpotifyError } from '@/lib/spotify';
import type { Track } from '@/lib/types';

export const maxDuration = 60;

const MAX_TRACKS = 1000;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const tracks = (body as { tracks?: unknown })?.tracks;
  const valid =
    Array.isArray(tracks) &&
    tracks.length > 0 &&
    tracks.length <= MAX_TRACKS &&
    tracks.every(
      (t) =>
        t &&
        typeof t === 'object' &&
        typeof (t as Track).trackId === 'string' &&
        typeof (t as Track).gameName === 'string'
    );
  if (!valid) {
    return NextResponse.json(
      { error: `tracks must be a list of 1–${MAX_TRACKS} tracks` },
      { status: 400 }
    );
  }

  if (!playlistBotConfigured()) {
    return NextResponse.json(
      {
        error:
          'Playlist creation is not set up on this server — the bot account is not connected. See the README (SPOTIFY_REFRESH_TOKEN).',
      },
      { status: 501 }
    );
  }

  try {
    const result = await spotifyPlaylist.deliver(tracks as Track[]);
    return NextResponse.json({ url: result.url, name: result.name });
  } catch (err) {
    console.error('playlist route failed:', err);
    if (err instanceof SpotifyError) {
      return NextResponse.json(
        { error: 'Spotify rejected the playlist request. Please try again in a minute.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: 'Something went wrong creating the playlist. Please try again.' },
      { status: 500 }
    );
  }
}
