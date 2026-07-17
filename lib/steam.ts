import { parseSteamInput } from './steam-id';
import type { SteamGame } from './types';

const API = 'https://api.steampowered.com';
export const DEFAULT_MIN_HOURS = 20;

export type SteamErrorCode = 'NOT_FOUND' | 'PRIVATE' | 'NO_QUALIFYING' | 'UPSTREAM';

export class SteamError extends Error {
  constructor(
    public readonly code: SteamErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'SteamError';
  }
}

function apiKey(): string {
  const key = process.env.STEAM_API_KEY;
  if (!key) throw new SteamError('UPSTREAM', 'STEAM_API_KEY is not configured');
  return key;
}

interface RawGame {
  appid: number;
  name: string;
  playtime_forever: number;
  img_icon_url?: string;
}

export async function resolveSteamId64(rawInput: string): Promise<string> {
  const parsed = parseSteamInput(rawInput);
  if (parsed.kind === 'invalid') {
    throw new SteamError('NOT_FOUND', `Unrecognized Steam ID input: ${rawInput}`);
  }
  if (parsed.kind === 'steamid64') return parsed.value;

  const res = await fetch(
    `${API}/ISteamUser/ResolveVanityURL/v1/?key=${apiKey()}&vanityurl=${encodeURIComponent(parsed.value)}`
  );
  if (!res.ok) throw new SteamError('UPSTREAM', `Steam API returned ${res.status}`);
  const data = await res.json();
  if (data.response?.success !== 1 || !data.response.steamid) {
    throw new SteamError('NOT_FOUND', `No Steam account for vanity name: ${parsed.value}`);
  }
  return data.response.steamid;
}

export async function getQualifyingGames(
  steamId64: string,
  minHours = DEFAULT_MIN_HOURS
): Promise<SteamGame[]> {
  const res = await fetch(
    `${API}/IPlayerService/GetOwnedGames/v1/?key=${apiKey()}&steamid=${steamId64}&include_appinfo=1&include_played_free_games=1&format=json`
  );
  if (!res.ok) throw new SteamError('UPSTREAM', `Steam API returned ${res.status}`);
  const data = await res.json();
  const games: RawGame[] | undefined = data.response?.games;
  if (!games) {
    throw new SteamError('PRIVATE', 'Game list unavailable — profile is likely private');
  }

  const qualifying = games
    .filter((g) => g.playtime_forever >= minHours * 60)
    .map((g) => ({
      appId: g.appid,
      name: g.name,
      hoursPlayed: Math.round((g.playtime_forever / 60) * 10) / 10,
      iconUrl: g.img_icon_url
        ? `https://media.steampowered.com/steamcommunity/public/images/apps/${g.appid}/${g.img_icon_url}.jpg`
        : null,
    }))
    .sort((a, b) => b.hoursPlayed - a.hoursPlayed);

  if (qualifying.length === 0) {
    throw new SteamError('NO_QUALIFYING', `No games with ${minHours}+ hours played`);
  }
  return qualifying;
}
