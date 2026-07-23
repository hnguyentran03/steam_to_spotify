import { addTracksToPlaylist, createPlaylist } from '../spotify';
import type { PlaylistDelivery, Track } from '../types';

export function playlistName(now = new Date()): string {
  const date = now.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return `Game soundtracks — ${date}`;
}

// Spotify caps playlist descriptions at 300 characters.
export function playlistDescription(tracks: Track[]): string {
  const games = [...new Set(tracks.map((t) => t.gameName))];
  const description = `Official soundtracks from my most-played Steam games: ${games.join(', ')}.`;
  return description.length <= 300 ? description : `${description.slice(0, 299)}…`;
}

// Bot-account delivery: creates a public playlist on the account whose
// refresh token is configured (SPOTIFY_REFRESH_TOKEN), so anyone with the
// returned link can open, follow, or share it.
export const spotifyPlaylist = {
  async deliver(tracks: Track[]) {
    const name = playlistName();
    const { id, url } = await createPlaylist(name, playlistDescription(tracks));
    const uniqueIds = [...new Set(tracks.map((t) => t.trackId))];
    await addTracksToPlaylist(id, uniqueIds);
    return { kind: 'playlist' as const, id, url, name };
  },
} satisfies PlaylistDelivery;
