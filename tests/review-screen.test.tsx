// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import ReviewScreen from '@/components/ReviewScreen';
import { CONFIDENT } from '@/lib/matcher';
import type { AlbumCandidate, ReviewMatch } from '@/lib/types';

const fetchMock = vi.fn();

function candidate(id: string, over: Partial<AlbumCandidate> = {}): AlbumCandidate {
  return {
    albumId: id,
    albumName: `${id} OST`,
    artistNames: ['Composer'],
    imageUrl: null,
    albumType: 'album',
    spotifyUrl: `https://open.spotify.com/album/${id}`,
    score: CONFIDENT,
    ...over,
  };
}

function searchResponse(candidates: AlbumCandidate[]): Response {
  return { ok: true, json: async () => ({ candidates }) } as unknown as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ReviewScreen', () => {
  it('keeps rows independent when two games share a display name', async () => {
    const matches: ReviewMatch[] = [
      { appId: 1, gameName: 'DOOM', candidates: [candidate('classic')] },
      { appId: 2, gameName: 'DOOM', candidates: [candidate('reboot')] },
    ];
    render(<ReviewScreen matches={matches} busy={false} onGenerate={vi.fn()} />);
    expect(screen.getByText(/2 of 2 included/)).toBeInTheDocument();

    const includes = screen.getAllByRole('checkbox', { name: /include/i });
    expect(includes).toHaveLength(2);
    await userEvent.click(includes[0]);

    expect(screen.getByText(/1 of 2 included/)).toBeInTheDocument();
    expect(includes[0]).not.toBeChecked();
    expect(includes[1]).toBeChecked();
    // The second card's album selection is untouched.
    expect(screen.getByRole('checkbox', { name: /reboot OST/ })).toBeChecked();
  });

  it('clears the needs-attention badge when a failed match is fixed via search', async () => {
    const matches: ReviewMatch[] = [
      { appId: 1, gameName: 'Hades', candidates: [candidate('h1')] },
      { appId: 2, gameName: 'Obscuria', candidates: [], error: true },
    ];
    fetchMock.mockResolvedValue(searchResponse([candidate('found', { score: 0 })]));
    render(<ReviewScreen matches={matches} busy={false} onGenerate={vi.fn()} />);
    expect(screen.getByText(/1 need attention/)).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 included/)).toBeInTheDocument();

    await userEvent.type(
      screen.getByRole('textbox', { name: /Search Spotify albums for Obscuria/ }),
      'obscuria soundtrack'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(screen.queryByText(/need attention/)).not.toBeInTheDocument();
    // The first search result is auto-selected, so the game is now included.
    expect(screen.getByText(/2 of 2 included/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /found OST/ })).toBeChecked();
  });

  it('merges search results into existing candidates without losing checks', async () => {
    const matches: ReviewMatch[] = [
      { appId: 1, gameName: 'Celeste', candidates: [candidate('base')] },
    ];
    fetchMock.mockResolvedValue(searchResponse([candidate('base'), candidate('extra', { score: 0 })]));
    render(<ReviewScreen matches={matches} busy={false} onGenerate={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Search for more albums' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: /Search Spotify albums for Celeste/ }),
      'celeste b-sides'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    // The duplicate is not re-added; the new album arrives unchecked.
    expect(screen.getAllByRole('checkbox', { name: /base OST/ })).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: /base OST/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /extra OST/ })).not.toBeChecked();
  });

  it('submits the checked albums with the chosen mode', async () => {
    const onGenerate = vi.fn();
    const matches: ReviewMatch[] = [
      { appId: 1, gameName: 'Hades', candidates: [candidate('h1'), candidate('h2', { score: 0 })] },
      { appId: 2, gameName: 'Celeste', candidates: [candidate('c1')] },
    ];
    render(<ReviewScreen matches={matches} busy={false} onGenerate={onGenerate} />);

    // Add Hades' second album, drop Celeste entirely.
    await userEvent.click(screen.getByRole('checkbox', { name: /h2 OST/ }));
    await userEvent.click(screen.getAllByRole('checkbox', { name: /include/i })[1]);
    await userEvent.click(screen.getByRole('radio', { name: 'Top 5 per album' }));
    await userEvent.click(screen.getByRole('button', { name: 'Generate track list' }));

    expect(onGenerate).toHaveBeenCalledWith(
      [
        { gameName: 'Hades', albumId: 'h1', albumName: 'h1 OST' },
        { gameName: 'Hades', albumId: 'h2', albumName: 'h2 OST' },
      ],
      'top5'
    );
  });

  it('marks a failed search as an error without duplicating the row', async () => {
    const matches: ReviewMatch[] = [
      { appId: 1, gameName: 'Obscuria', candidates: [], error: false },
    ];
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) } as unknown as Response);
    render(<ReviewScreen matches={matches} busy={false} onGenerate={vi.fn()} />);

    await userEvent.type(
      screen.getByRole('textbox', { name: /Search Spotify albums for Obscuria/ }),
      'anything'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(screen.getByText('match failed')).toBeInTheDocument();
    expect(screen.getByText(/1 need attention/)).toBeInTheDocument();
  });
});
