// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import ResultsView from '@/components/ResultsView';
import type { Track } from '@/lib/types';

const fetchMock = vi.fn();

function track(trackId: string, name: string, gameName: string, albumName = `${gameName} OST`): Track {
  return {
    trackId,
    name,
    artistNames: ['Composer'],
    albumName,
    gameName,
    durationMs: 90_000,
    spotifyUrl: `https://open.spotify.com/track/${trackId}`,
  };
}

// The same trackId on two albums must stay independently selectable —
// selection is keyed by index, not id.
const tracks = [
  track('t1', 'Main Theme', 'Hades'),
  track('t1', 'Main Theme (reprise)', 'Hades', 'Hades DLC OST'),
  track('t2', 'Reach for the Summit', 'Celeste'),
];

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ResultsView', () => {
  it('shows an album heading above each album group, including single-album games', () => {
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);
    // Hades has two albums (base + DLC), Celeste one — all three get headings.
    expect(screen.getByText('Hades OST')).toBeInTheDocument();
    expect(screen.getByText('Hades DLC OST')).toBeInTheDocument();
    expect(screen.getByText('Celeste OST')).toBeInTheDocument();
  });

  it('toggles rows by position, leaving a duplicate trackId unaffected', async () => {
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);
    expect(screen.getByText(/3 of 3 tracks selected/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Include Main Theme' }));

    expect(screen.getByText(/2 of 3 tracks selected/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Include Main Theme' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Include Main Theme (reprise)' })).toBeChecked();
  });

  it('creates a playlist from only the selected tracks', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://open.spotify.com/playlist/p1', name: 'Game soundtracks' }),
    } as unknown as Response);
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Include Reach for the Summit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create Spotify playlist' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.tracks.map((t: Track) => t.name)).toEqual(['Main Theme', 'Main Theme (reprise)']);
    expect(await screen.findByRole('link', { name: 'Game soundtracks' })).toHaveAttribute(
      'href',
      'https://open.spotify.com/playlist/p1'
    );
  });

  it('shows the server error message when playlist creation fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Too many playlists created from your network — try again in a few minutes.' }),
    } as unknown as Response);
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Create Spotify playlist' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many playlists/);
  });

  async function createPlaylistWithToken() {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        url: 'https://open.spotify.com/playlist/p1',
        name: 'Game soundtracks',
        deleteToken: 'p1.abc123',
      }),
    } as unknown as Response);
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create Spotify playlist' }));
    return screen.findByRole('button', { name: 'Delete playlist' });
  }

  it('deletes the playlist after a two-click confirm', async () => {
    const deleteButton = await createPlaylistWithToken();
    await userEvent.click(deleteButton);
    // First click only arms the confirm — no request yet.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true }),
    } as unknown as Response);
    await userEvent.click(screen.getByRole('button', { name: 'Delete — are you sure?' }));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/spotify/playlist');
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(String(init?.body))).toEqual({ token: 'p1.abc123' });
    expect(await screen.findByText('Playlist deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Game soundtracks' })).not.toBeInTheDocument();
  });

  it('does not let a stale in-flight delete clobber a playlist created after it', async () => {
    const deleteButton = await createPlaylistWithToken();
    await userEvent.click(deleteButton);

    let resolveDelete!: (value: unknown) => void;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDelete = resolve;
      })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete — are you sure?' }));
    expect(await screen.findByRole('button', { name: 'Deleting…' })).toBeInTheDocument();

    // While the delete is still in flight, create a new playlist.
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        url: 'https://open.spotify.com/playlist/p2',
        name: 'New soundtracks',
        deleteToken: 'p2.def456',
      }),
    } as unknown as Response);
    await userEvent.click(screen.getByRole('button', { name: 'Create Spotify playlist' }));
    expect(await screen.findByRole('link', { name: 'New soundtracks' })).toHaveAttribute(
      'href',
      'https://open.spotify.com/playlist/p2'
    );

    // Now let the stale delete resolve — it must not touch the new playlist's state.
    await act(async () => {
      resolveDelete({ ok: true, json: async () => ({ ok: true }) } as unknown as Response);
      await Promise.resolve();
    });

    expect(screen.getByRole('link', { name: 'New soundtracks' })).toBeInTheDocument();
    expect(screen.queryByText('Playlist deleted.')).not.toBeInTheDocument();
  });

  it('offers a retry when the delete fails', async () => {
    const deleteButton = await createPlaylistWithToken();
    await userEvent.click(deleteButton);
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'nope' }),
    } as unknown as Response);
    await userEvent.click(screen.getByRole('button', { name: 'Delete — are you sure?' }));

    const retry = await screen.findByRole('button', { name: 'Delete failed — try again' });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true }),
    } as unknown as Response);
    await userEvent.click(retry);
    expect(await screen.findByText('Playlist deleted.')).toBeInTheDocument();
  });

  it('shows no delete button when the server sends no token', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ url: 'https://open.spotify.com/playlist/p1', name: 'Game soundtracks' }),
    } as unknown as Response);
    render(<ResultsView tracks={tracks} onRestart={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create Spotify playlist' }));
    await screen.findByRole('link', { name: 'Game soundtracks' });
    expect(screen.queryByRole('button', { name: 'Delete playlist' })).not.toBeInTheDocument();
  });
});
