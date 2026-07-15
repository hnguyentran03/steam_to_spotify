import { NextResponse } from 'next/server';
import { getQualifyingGames, resolveSteamId64, SteamError, type SteamErrorCode } from '@/lib/steam';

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
    error: 'No games with more than 20 hours played on this account.',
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
  const steamInput = (body as { steamInput?: unknown })?.steamInput;
  if (typeof steamInput !== 'string' || steamInput.trim() === '') {
    return NextResponse.json({ error: 'steamInput is required' }, { status: 400 });
  }

  try {
    const steamId64 = await resolveSteamId64(steamInput);
    const games = await getQualifyingGames(steamId64);
    return NextResponse.json({ games });
  } catch (err) {
    if (err instanceof SteamError) {
      const { status, error } = ERROR_RESPONSES[err.code];
      return NextResponse.json({ error, code: err.code }, { status });
    }
    console.error('steam/games unexpected error:', err);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.', code: 'UPSTREAM' },
      { status: 500 }
    );
  }
}
