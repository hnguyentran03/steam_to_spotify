// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import Wizard from '@/components/Wizard';

const fetchMock = vi.fn();

function ok(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

function fail(status: number, body: unknown = {}): Response {
  return { ok: false, status, json: async () => body } as unknown as Response;
}

// 7 games → the match step must chunk into 5 + 2.
const games = Array.from({ length: 7 }, (_, i) => ({
  appId: i + 1,
  name: `Game ${i + 1}`,
  hoursPlayed: 100 - i,
  iconUrl: null,
}));

function matchResult(name: string) {
  return {
    gameName: name,
    candidates: [
      {
        albumId: `album-${name.replaceAll(' ', '')}`,
        albumName: `${name} OST`,
        artistNames: ['Composer'],
        imageUrl: null,
        albumType: 'album',
        spotifyUrl: '',
        score: 100,
      },
    ],
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Wizard', () => {
  it('chunks matching, degrades failed chunks per game, and surfaces partial track failures', async () => {
    const matchBodies: string[][] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/steam/games') return ok({ games });
      if (url === '/api/spotify/match') {
        const body = JSON.parse(String(init?.body)) as { games: string[] };
        matchBodies.push(body.games);
        // Second chunk (Games 6–7) fails wholesale.
        if (body.games.includes('Game 6')) return fail(502);
        return ok({ results: body.games.map(matchResult) });
      }
      if (url === '/api/spotify/tracks') {
        const body = JSON.parse(String(init?.body)) as {
          selections: { gameName: string }[];
        };
        // Game 1's album fetch fails server-side; the rest yield one track each.
        return ok({
          tracks: body.selections
            .filter((s) => s.gameName !== 'Game 1')
            .map((s, i) => ({
              trackId: `t${i}`,
              name: `Theme of ${s.gameName}`,
              artistNames: ['Composer'],
              albumName: `${s.gameName} OST`,
              gameName: s.gameName,
              durationMs: 60_000,
              spotifyUrl: '',
            })),
          failed: ['Game 1'],
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    render(<Wizard />);

    // Step 1: look up the Steam library.
    await userEvent.type(
      screen.getByRole('textbox', { name: /Steam ID/ }),
      '76561198000000001'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Find my games' }));

    // Step 2: all 7 games preselected; continue to matching.
    expect(await screen.findByText(/7 games with 20\+ hours/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Find soundtracks/ }));

    // Step 3 → review: matching ran in two chunks; the failed chunk degraded
    // into per-game error rows instead of vanishing.
    expect(await screen.findByText(/5 of 7 included/)).toBeInTheDocument();
    expect(matchBodies).toEqual([
      ['Game 1', 'Game 2', 'Game 3', 'Game 4', 'Game 5'],
      ['Game 6', 'Game 7'],
    ]);
    expect(screen.getByText(/2 need attention/)).toBeInTheDocument();
    expect(screen.getAllByText('match failed')).toHaveLength(2);

    // Step 4: generate tracks; Game 1 fails but the rest still arrive.
    await userEvent.click(screen.getByRole('button', { name: 'Generate track list' }));

    expect(await screen.findByText(/4 of 4 tracks selected/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't fetch tracks for: Game 1"
    );
    expect(screen.getByText('Theme of Game 2')).toBeInTheDocument();
  });

  it('shows the API error and stays on the form when the Steam lookup fails', async () => {
    fetchMock.mockResolvedValue(fail(403, { error: "That profile's game details are private." }));
    render(<Wizard />);

    await userEvent.type(screen.getByRole('textbox', { name: /Steam ID/ }), 'someone');
    await userEvent.click(screen.getByRole('button', { name: 'Find my games' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/private/);
    expect(screen.getByRole('button', { name: 'Find my games' })).toBeInTheDocument();
  });

  it('keeps nothing when every tracks chunk fails and stays on review', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/steam/games') return ok({ games: games.slice(0, 2) });
      if (url === '/api/spotify/match') {
        return ok({ results: ['Game 1', 'Game 2'].map(matchResult) });
      }
      if (url === '/api/spotify/tracks') {
        return fail(502, { error: 'Spotify is having trouble fetching tracks. Try again.' });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    render(<Wizard />);

    await userEvent.type(screen.getByRole('textbox', { name: /Steam ID/ }), '76561198000000001');
    await userEvent.click(screen.getByRole('button', { name: 'Find my games' }));
    await userEvent.click(await screen.findByRole('button', { name: /Find soundtracks/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Generate track list' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/having trouble fetching tracks/);
    // Still on the review step, selections intact.
    expect(screen.getByText(/2 of 2 included/)).toBeInTheDocument();
  });
});
