export interface SteamGame {
  appId: number;
  name: string;
  hoursPlayed: number;
  iconUrl: string | null;
}

export interface AlbumCandidate {
  albumId: string;
  albumName: string;
  artistNames: string[];
  imageUrl: string | null;
  albumType: string;
  spotifyUrl: string;
  score: number;
}

export interface GameMatch {
  gameName: string;
  candidates: AlbumCandidate[]; // sorted best-first; empty = no confident match
  error?: boolean; // true when matching failed (retryable), distinct from "no match"
}

export interface Track {
  trackId: string;
  name: string;
  artistNames: string[];
  albumName: string;
  gameName: string;
  durationMs: number;
  spotifyUrl: string;
}

export type TracksPerGame = 'one' | 'top5' | 'all';

export type DeliveryResult =
  | { kind: 'tracklist'; text: string }
  | { kind: 'playlist'; url: string; name: string };

export interface PlaylistDelivery {
  deliver(tracks: Track[]): Promise<DeliveryResult>;
}
