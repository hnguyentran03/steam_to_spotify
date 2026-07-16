'use client';

import { useState } from 'react';
import { CONFIDENT } from '@/lib/matcher';
import type { AlbumCandidate, GameMatch, TracksPerGame } from '@/lib/types';

interface RowState {
  albumId: string | null; // null = excluded
  candidates: AlbumCandidate[];
  searchOpen: boolean;
  searchBusy: boolean;
  error: boolean;
}

interface Props {
  matches: GameMatch[];
  busy: boolean;
  onGenerate(
    selections: { gameName: string; albumId: string; albumName: string }[],
    mode: TracksPerGame
  ): void;
}

export default function ReviewScreen({ matches, busy, onGenerate }: Props) {
  const [mode, setMode] = useState<TracksPerGame>('top5');
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      matches.map((m) => [
        m.gameName,
        {
          albumId: m.candidates[0]?.albumId ?? null,
          candidates: m.candidates,
          searchOpen: m.candidates.length === 0,
          searchBusy: false,
          error: m.error ?? false,
        },
      ])
    )
  );

  function patchRow(game: string, patch: Partial<RowState>) {
    setRows((prev) => ({ ...prev, [game]: { ...prev[game], ...patch } }));
  }

  async function manualSearch(game: string, query: string) {
    if (!query.trim()) return;
    patchRow(game, { searchBusy: true });
    try {
      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(query.trim())}`);
      if (!res.ok) throw new Error('search failed');
      const data = await res.json();
      patchRow(game, {
        candidates: data.candidates,
        albumId: data.candidates[0]?.albumId ?? null,
        error: false,
      });
    } catch {
      patchRow(game, { error: true });
    } finally {
      patchRow(game, { searchBusy: false });
    }
  }

  const included = Object.entries(rows).filter(([, r]) => r.albumId !== null);
  const needsAttention = matches.filter((m) => {
    const top = m.candidates[0];
    return m.error || !top || top.score < CONFIDENT;
  }).length;

  function submit() {
    const selections = included.map(([gameName, r]) => {
      const album = r.candidates.find((c) => c.albumId === r.albumId)!;
      return { gameName, albumId: album.albumId, albumName: album.albumName };
    });
    onGenerate(selections, mode);
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">
        Review matches — {included.length} of {matches.length} included
        {needsAttention > 0 && (
          <span className="ml-2 text-sm font-normal text-amber-600">
            {needsAttention} need attention
          </span>
        )}
      </h2>

      <ul className="flex flex-col gap-3">
        {matches.map((m) => {
          const row = rows[m.gameName];
          const selectedAlbum = row.candidates.find((c) => c.albumId === row.albumId);
          const excluded = row.albumId === null;
          return (
            <li
              key={m.gameName}
              className={`rounded border p-3 ${excluded ? 'opacity-60' : ''} border-zinc-200 dark:border-zinc-800`}
            >
              <div className="flex items-center gap-3">
                <span className="flex-1 font-medium">{m.gameName}</span>
                {row.error && <span className="text-sm text-red-600">match failed</span>}
                <label className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={!excluded}
                    disabled={row.candidates.length === 0}
                    onChange={() =>
                      patchRow(m.gameName, {
                        albumId: excluded ? (row.candidates[0]?.albumId ?? null) : null,
                      })
                    }
                  />
                  include
                </label>
              </div>

              {row.candidates.length > 0 ? (
                <div className="mt-2 flex items-center gap-3">
                  {selectedAlbum?.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={selectedAlbum.imageUrl} alt="" className="h-12 w-12 rounded" />
                  )}
                  <select
                    className="flex-1 rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                    value={row.albumId ?? ''}
                    disabled={excluded}
                    onChange={(e) => patchRow(m.gameName, { albumId: e.target.value })}
                  >
                    {row.candidates.map((c) => (
                      <option key={c.albumId} value={c.albumId}>
                        {c.albumName} — {c.artistNames.join(', ')}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="mt-2 text-sm text-zinc-500">
                  No confident match found — search manually below or leave excluded.
                </p>
              )}

              <div className="mt-2">
                {row.searchOpen ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem('q') as HTMLInputElement;
                      manualSearch(m.gameName, input.value);
                    }}
                  >
                    <input
                      name="q"
                      placeholder={`Search Spotify albums for ${m.gameName}…`}
                      aria-label={`Search Spotify albums for ${m.gameName}`}
                      className="flex-1 rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <button
                      type="submit"
                      disabled={row.searchBusy}
                      className="rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
                    >
                      {row.searchBusy ? '…' : 'Search'}
                    </button>
                  </form>
                ) : (
                  <button
                    className="text-sm underline"
                    onClick={() => patchRow(m.gameName, { searchOpen: true })}
                  >
                    Search manually
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between rounded border border-zinc-200 p-3 dark:border-zinc-800">
        <fieldset className="flex gap-4 text-sm">
          <legend className="sr-only">Tracks per game</legend>
          {(
            [
              ['one', '1 track'],
              ['top5', 'Top 5 tracks'],
              ['all', 'Full album'],
            ] as [TracksPerGame, string][]
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-1">
              <input
                type="radio"
                name="mode"
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button
          onClick={submit}
          disabled={busy || included.length === 0}
          className="rounded bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Building…' : `Generate track list (${included.length} games)`}
        </button>
      </div>
    </div>
  );
}
