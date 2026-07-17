'use client';

import { useState } from 'react';
import { CONFIDENT } from '@/lib/matcher';
import type { AlbumCandidate, GameMatch, TracksPerGame } from '@/lib/types';

interface RowState {
  albumIds: string[]; // checked albums; empty = game excluded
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
  const [mode, setMode] = useState<TracksPerGame>('all');
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      matches.map((m) => [
        m.gameName,
        {
          albumIds: m.candidates[0] ? [m.candidates[0].albumId] : [],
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

  function toggleAlbum(game: string, albumId: string) {
    setRows((prev) => {
      const row = prev[game];
      const albumIds = row.albumIds.includes(albumId)
        ? row.albumIds.filter((id) => id !== albumId)
        : [...row.albumIds, albumId];
      return { ...prev, [game]: { ...row, albumIds } };
    });
  }

  async function manualSearch(game: string, query: string) {
    if (!query.trim()) return;
    patchRow(game, { searchBusy: true });
    try {
      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(query.trim())}`);
      if (!res.ok) throw new Error('search failed');
      const data = await res.json();
      // Merge search results into the existing candidates so users can add
      // DLC/extra albums without losing what's already checked.
      setRows((prev) => {
        const row = prev[game];
        const seen = new Set(row.candidates.map((c) => c.albumId));
        const merged = [
          ...row.candidates,
          ...(data.candidates as AlbumCandidate[]).filter((c) => !seen.has(c.albumId)),
        ];
        const albumIds =
          row.albumIds.length === 0 && data.candidates[0]
            ? [data.candidates[0].albumId]
            : row.albumIds;
        return { ...prev, [game]: { ...row, candidates: merged, albumIds, error: false } };
      });
    } catch {
      patchRow(game, { error: true });
    } finally {
      patchRow(game, { searchBusy: false });
    }
  }

  const included = Object.entries(rows).filter(([, r]) => r.albumIds.length > 0);
  const albumCount = included.reduce((n, [, r]) => n + r.albumIds.length, 0);
  const needsAttention = matches.filter((m) => {
    const top = m.candidates[0];
    return m.error || !top || top.score < CONFIDENT;
  }).length;

  function submit() {
    const selections = included.flatMap(([gameName, r]) =>
      r.candidates
        .filter((c) => r.albumIds.includes(c.albumId))
        .map((c) => ({ gameName, albumId: c.albumId, albumName: c.albumName }))
    );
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
          const excluded = row.albumIds.length === 0;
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
                        albumIds: excluded
                          ? row.candidates[0]
                            ? [row.candidates[0].albumId]
                            : []
                          : [],
                      })
                    }
                  />
                  include
                </label>
              </div>

              {row.candidates.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1">
                  {row.candidates.map((c) => (
                    <li key={c.albumId}>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="shrink-0"
                          checked={row.albumIds.includes(c.albumId)}
                          onChange={() => toggleAlbum(m.gameName, c.albumId)}
                        />
                        {c.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.imageUrl} alt="" className="h-8 w-8 shrink-0 rounded" />
                        )}
                        <span className="min-w-0 flex-1 break-words">
                          {c.albumName} — {c.artistNames.join(', ')}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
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
                    Search for more albums
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-zinc-200 p-3 dark:border-zinc-800">
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <legend className="sr-only">Tracks per album</legend>
          {(
            [
              ['one', '1 track per album'],
              ['top5', 'Top 5 per album'],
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
        <div className="flex flex-col items-end gap-1">
          <span className="text-sm text-zinc-500">
            {albumCount} album{albumCount === 1 ? '' : 's'}, {included.length} game
            {included.length === 1 ? '' : 's'}
          </span>
          <button
            onClick={submit}
            disabled={busy || included.length === 0}
            className="rounded bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            {busy ? 'Building…' : 'Generate track list'}
          </button>
        </div>
      </div>
    </div>
  );
}
