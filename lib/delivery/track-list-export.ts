import type { DeliveryResult, PlaylistDelivery, Track } from '../types';

export function formatTrackList(tracks: Track[]): string {
  const byGame = new Map<string, Track[]>();
  for (const t of tracks) {
    const list = byGame.get(t.gameName) ?? [];
    list.push(t);
    byGame.set(t.gameName, list);
  }

  const sections: string[] = [];
  for (const [game, ts] of byGame) {
    const lines = [`== ${game} ==`];
    ts.forEach((t, i) => {
      lines.push(`${i + 1}. ${t.name} — ${t.artistNames.join(', ')} — ${t.spotifyUrl}`);
    });
    sections.push(lines.join('\n'));
  }
  return sections.join('\n\n');
}

export const trackListExport: PlaylistDelivery = {
  async deliver(tracks: Track[]): Promise<DeliveryResult> {
    return { kind: 'tracklist', text: formatTrackList(tracks) };
  },
};
