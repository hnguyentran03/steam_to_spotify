import { NextResponse } from 'next/server';
import {
  DEFAULT_MIN_HOURS,
  getQualifyingGames,
  resolveSteamId64,
  SteamError,
  type SteamErrorCode,
} from '@/lib/steam';

const ERROR_RESPONSES: Record<SteamErrorCode, { status: number; error: string }> = {
  NOT_FOUND: {
    status: 404,
    error: "Couldn't find that Steam account. Double-check the ID, vanity name, or profile URL.",
  },
  PRIVATE: {
    status: 403,
    error:
      'That profile\'s game details are private. In Steam: Profile → Edit Profile → Privacy Settings → set "Game details" to Public, then try again.',
  },
  NO_QUALIFYING: {
    status: 404,
    error: '', // built per-request from the requested threshold
  },
  UPSTREAM: {
    status: 502,
    error: 'Steam is having trouble right now. Please try again in a minute.',
  },
};

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { steamInput, minHours: rawMinHours } = (body ?? {}) as {
    steamInput?: unknown;
    minHours?: unknown;
  };
  if (typeof steamInput !== 'string' || steamInput.trim() === '') {
    return NextResponse.json({ error: 'steamInput is required' }, { status: 400 });
  }
  let minHours = DEFAULT_MIN_HOURS;
  if (rawMinHours !== undefined) {
    if (typeof rawMinHours !== 'number' || !Number.isFinite(rawMinHours) || rawMinHours < 0) {
      return NextResponse.json(
        { error: 'minHours must be a number of hours, 0 or more' },
        { status: 400 }
      );
    }
    minHours = rawMinHours;
  }

  try {
    const steamId64 = await resolveSteamId64(steamInput);
    const games = await getQualifyingGames(steamId64, minHours);
    return NextResponse.json({ games });
  } catch (err) {
    if (err instanceof SteamError) {
      if (err.code === 'UPSTREAM') console.error('steam/games upstream error:', err.message);
      const { status, error } = ERROR_RESPONSES[err.code];
      const message =
        err.code === 'NO_QUALIFYING'
          ? `No games with at least ${minHours} hours played on this account.`
          : error;
      return NextResponse.json({ error: message, code: err.code }, { status });
    }
    console.error('steam/games unexpected error:', err);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.', code: 'UPSTREAM' },
      { status: 500 }
    );
  }
}
