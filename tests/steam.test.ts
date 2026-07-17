import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getQualifyingGames, resolveSteamId64, SteamError } from '@/lib/steam';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  process.env.STEAM_API_KEY = 'test-key';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveSteamId64', () => {
  it('passes a steamID64 through without calling Steam', async () => {
    await expect(resolveSteamId64('76561198000000001')).resolves.toBe('76561198000000001');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('resolves a vanity name via ResolveVanityURL', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ response: { success: 1, steamid: '76561198000000002' } })
    );
    await expect(resolveSteamId64('gaben')).resolves.toBe('76561198000000002');
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('ResolveVanityURL');
    expect(url).toContain('vanityurl=gaben');
  });

  it('throws NOT_FOUND when vanity resolution fails', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: { success: 42 } }));
    await expect(resolveSteamId64('nobody')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('throws NOT_FOUND for invalid input without calling Steam', async () => {
    await expect(resolveSteamId64('!!!not valid!!!')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws UPSTREAM on Steam 5xx', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
    await expect(resolveSteamId64('gaben')).rejects.toMatchObject({ code: 'UPSTREAM' });
  });
});

describe('getQualifyingGames', () => {
  const games = [
    { appid: 1, name: 'Short Game', playtime_forever: 1199, img_icon_url: 'aa' },
    { appid: 2, name: 'Exactly 20h', playtime_forever: 1200, img_icon_url: 'bb' },
    { appid: 3, name: 'Long Game', playtime_forever: 6000, img_icon_url: '' },
  ];

  it('filters to >= 1200 minutes, maps hours, sorts by hours desc', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: { game_count: 3, games } }));
    const result = await getQualifyingGames('76561198000000001');
    expect(result).toEqual([
      {
        appId: 3,
        name: 'Long Game',
        hoursPlayed: 100,
        iconUrl: null,
      },
      {
        appId: 2,
        name: 'Exactly 20h',
        hoursPlayed: 20,
        iconUrl: 'https://media.steampowered.com/steamcommunity/public/images/apps/2/bb.jpg',
      },
    ]);
  });

  it('requests appinfo and played free games', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: { game_count: 3, games } }));
    await getQualifyingGames('76561198000000001');
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('include_appinfo=1');
    expect(url).toContain('include_played_free_games=1');
  });

  it('throws PRIVATE when response has no games key (private profile)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: {} }));
    await expect(getQualifyingGames('76561198000000001')).rejects.toMatchObject({
      code: 'PRIVATE',
    });
  });

  it('accepts a custom hour threshold', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: { game_count: 3, games } }));
    const result = await getQualifyingGames('76561198000000001', 10);
    // games 1 and 2 both round to 20.0h, so the stable sort keeps their input order
    expect(result.map((g) => g.appId)).toEqual([3, 1, 2]);
  });

  it('throws NO_QUALIFYING when nothing crosses a custom threshold', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ response: { game_count: 3, games } }));
    await expect(getQualifyingGames('76561198000000001', 200)).rejects.toMatchObject({
      code: 'NO_QUALIFYING',
    });
  });

  it('throws NO_QUALIFYING when nothing crosses 20 hours', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ response: { game_count: 1, games: [games[0]] } })
    );
    await expect(getQualifyingGames('76561198000000001')).rejects.toMatchObject({
      code: 'NO_QUALIFYING',
    });
  });

  it('throws UPSTREAM on Steam 5xx', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 502));
    await expect(getQualifyingGames('76561198000000001')).rejects.toBeInstanceOf(SteamError);
  });
});
