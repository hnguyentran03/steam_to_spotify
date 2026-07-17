import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/steam', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/steam')>();
  return {
    ...actual,
    resolveSteamId64: vi.fn(),
    getQualifyingGames: vi.fn(),
  };
});

import { POST } from '@/app/api/steam/games/route';
import { getQualifyingGames, resolveSteamId64, SteamError } from '@/lib/steam';

function request(body: unknown): Request {
  return new Request('http://localhost/api/steam/games', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.mocked(resolveSteamId64).mockReset();
  vi.mocked(getQualifyingGames).mockReset();
});

describe('POST /api/steam/games', () => {
  it('returns games on success', async () => {
    vi.mocked(resolveSteamId64).mockResolvedValue('76561198000000001');
    vi.mocked(getQualifyingGames).mockResolvedValue([
      { appId: 1, name: 'Hades', hoursPlayed: 50, iconUrl: null },
    ]);
    const res = await POST(request({ steamInput: 'gaben' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      games: [{ appId: 1, name: 'Hades', hoursPlayed: 50, iconUrl: null }],
    });
  });

  it('400s on missing steamInput', async () => {
    const res = await POST(request({}));
    expect(res.status).toBe(400);
  });

  it('passes minHours through and defaults to 20', async () => {
    vi.mocked(resolveSteamId64).mockResolvedValue('76561198000000001');
    vi.mocked(getQualifyingGames).mockResolvedValue([
      { appId: 1, name: 'Hades', hoursPlayed: 50, iconUrl: null },
    ]);
    await POST(request({ steamInput: 'gaben', minHours: 5 }));
    expect(vi.mocked(getQualifyingGames)).toHaveBeenLastCalledWith('76561198000000001', 5);
    await POST(request({ steamInput: 'gaben' }));
    expect(vi.mocked(getQualifyingGames)).toHaveBeenLastCalledWith('76561198000000001', 20);
  });

  it('400s on invalid minHours', async () => {
    expect((await POST(request({ steamInput: 'gaben', minHours: -3 }))).status).toBe(400);
    expect((await POST(request({ steamInput: 'gaben', minHours: 'lots' }))).status).toBe(400);
  });

  it("NO_QUALIFYING message reflects the requested threshold", async () => {
    vi.mocked(resolveSteamId64).mockResolvedValue('76561198000000001');
    vi.mocked(getQualifyingGames).mockRejectedValue(new SteamError('NO_QUALIFYING', 'x'));
    const res = await POST(request({ steamInput: 'gaben', minHours: 5 }));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/5 hours/);
  });

  it('maps NOT_FOUND to 404 with a friendly message', async () => {
    vi.mocked(resolveSteamId64).mockRejectedValue(new SteamError('NOT_FOUND', 'x'));
    const res = await POST(request({ steamInput: 'nobody' }));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('NOT_FOUND');
    expect(body.error).toMatch(/couldn't find/i);
  });

  it('maps PRIVATE to 403 with privacy instructions', async () => {
    vi.mocked(resolveSteamId64).mockResolvedValue('76561198000000001');
    vi.mocked(getQualifyingGames).mockRejectedValue(new SteamError('PRIVATE', 'x'));
    const res = await POST(request({ steamInput: '76561198000000001' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/game details/i);
  });

  it('maps NO_QUALIFYING to 404 with its own message', async () => {
    vi.mocked(resolveSteamId64).mockResolvedValue('76561198000000001');
    vi.mocked(getQualifyingGames).mockRejectedValue(new SteamError('NO_QUALIFYING', 'x'));
    const res = await POST(request({ steamInput: '76561198000000001' }));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/20 hours/i);
  });

  it('maps UPSTREAM to 502', async () => {
    vi.mocked(resolveSteamId64).mockRejectedValue(new SteamError('UPSTREAM', 'x'));
    const res = await POST(request({ steamInput: 'gaben' }));
    expect(res.status).toBe(502);
  });
});
