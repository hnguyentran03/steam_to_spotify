'use client';

import { useState } from 'react';
import { CONFIDENT } from '@/lib/matcher';
import type { AlbumCandidate, ReviewMatch, TracksPerGame } from '@/lib/types';

interface RowState {
  albumIds: string[]; // checked albums; empty = game excluded
  candidates: AlbumCandidate[];
  searchOpen: boolean;
  searchBusy: boolean;
  error: boolean;
  attended: boolean; // user acted on this row — it no longer "needs attention"
}

interface Props {
  matches: ReviewMatch[];
  busy: boolean;
  onGenerate(
    selections: { gameName: string; albumId: string; albumName: string }[],
    mode: TracksPerGame
  ): void;
}

export default function ReviewScreen({ matches, busy, onGenerate }: Props) {
  const [mode, setMode] = useState<TracksPerGame>('all');
  const [rows, setRows] = useState<Record<number, RowState>>(() =>
    Object.fromEntries(
      matches.map((m) => [
        m.appId,
        {
          albumIds: m.candidates[0] ? [m.candidates[0].albumId] : [],
          candidates: m.candidates,
          searchOpen: m.candidates.length === 0,
          searchBusy: false,
          error: m.error ?? false,
          attended: false,
        },
      ])
    )
  );

  function patchRow(appId: number, patch: Partial<RowState>) {
    setRows((prev) => ({ ...prev, [appId]: { ...prev[appId], ...patch } }));
  }

  function toggleAlbum(appId: number, albumId: string) {
    setRows((prev) => {
      const row = prev[appId];
      const albumIds = row.albumIds.includes(albumId)
        ? row.albumIds.filter((id) => id !== albumId)
        : [...row.albumIds, albumId];
      return { ...prev, [appId]: { ...row, albumIds, attended: true } };
    });
  }

  async function manualSearch(appId: number, query: string) {
    if (!query.trim()) return;
    patchRow(appId, { searchBusy: true });
    try {
      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(query.trim())}`);
      if (!res.ok) throw new Error('search failed');
      const data = await res.json();
      // Merge search results into the existing candidates so users can add
      // DLC/extra albums without losing what's already checked.
      setRows((prev) => {
        const row = prev[appId];
        const seen = new Set(row.candidates.map((c) => c.albumId));
        const merged = [
          ...row.candidates,
          ...(data.candidates as AlbumCandidate[]).filter((c) => !seen.has(c.albumId)),
        ];
        const albumIds =
          row.albumIds.length === 0 && data.candidates[0]
            ? [data.candidates[0].albumId]
            : row.albumIds;
        return {
          ...prev,
          [appId]: { ...row, candidates: merged, albumIds, error: false, attended: true },
        };
      });
    } catch {
      patchRow(appId, { error: true });
    } finally {
      patchRow(appId, { searchBusy: false });
    }
  }

  const included = matches.filter((m) => rows[m.appId].albumIds.length > 0);
  const albumCount = included.reduce((n, m) => n + rows[m.appId].albumIds.length, 0);
  const needsAttention = matches.filter((m) => {
    const r = rows[m.appId];
    const top = r.candidates[0];
    return r.error || (!r.attended && (!top || top.score < CONFIDENT));
  }).length;

  function submit() {
    const selections = included.flatMap((m) => {
      const r = rows[m.appId];
      return r.candidates
        .filter((c) => r.albumIds.includes(c.albumId))
        .map((c) => ({ gameName: m.gameName, albumId: c.albumId, albumName: c.albumName }));
    });
    onGenerate(selections, mode);
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-lg font-semibold">
        Review matches — {included.length} of {matches.length} included
        {needsAttention > 0 && (
          <span className="ml-2 font-sans text-sm font-normal text-amber-400">
            {needsAttention} need attention
          </span>
        )}
      </h2>

      <ul className="flex flex-col gap-3">
        {matches.map((m) => {
          const row = rows[m.appId];
          const excluded = row.albumIds.length === 0;
          return (
            <li
              key={m.appId}
              className={`border-2 border-line bg-panel p-3 ${excluded ? 'opacity-50' : ''}`}
            >
              <label
                className={`flex select-none items-center gap-3 ${row.candidates.length === 0 ? '' : 'cursor-pointer'}`}
              >
                <span className="flex-1 font-display font-semibold">{m.gameName}</span>
                {row.error && <span className="text-sm text-red-400">match failed</span>}
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <input
                    type="checkbox"
                    checked={!excluded}
                    disabled={row.candidates.length === 0}
                    onChange={() =>
                      patchRow(m.appId, {
                        albumIds: excluded
                          ? row.candidates[0]
                            ? [row.candidates[0].albumId]
                            : []
                          : [],
                        attended: true,
                      })
                    }
                  />
                  include
                </span>
              </label>

              {row.candidates.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1">
                  {row.candidates.map((c) => (
                    <li key={c.albumId}>
                      <label className="flex cursor-pointer select-none items-center gap-2 px-1 py-1 text-sm transition-colors hover:bg-bg/60">
                        <input
                          type="checkbox"
                          checked={row.albumIds.includes(c.albumId)}
                          onChange={() => toggleAlbum(m.appId, c.albumId)}
                        />
                        {c.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.imageUrl} alt="" className="h-8 w-8 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1 break-words">
                          {c.albumName}
                          <span className="text-muted"> — {c.artistNames.join(', ')}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">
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
                      manualSearch(m.appId, input.value);
                    }}
                  >
                    <input
                      name="q"
                      placeholder={`Search Spotify albums for ${m.gameName}…`}
                      aria-label={`Search Spotify albums for ${m.gameName}`}
                      className="flex-1 border-2 border-line bg-bg px-2 py-1 text-sm placeholder:text-muted/60"
                    />
                    <button
                      type="submit"
                      disabled={row.searchBusy}
                      className="border-2 border-line px-3 py-1 text-sm text-muted transition-colors hover:border-muted hover:text-ink"
                    >
                      {row.searchBusy ? '…' : 'Search'}
                    </button>
                  </form>
                ) : (
                  <button
                    className="text-sm text-muted underline hover:text-ink"
                    onClick={() => patchRow(m.appId, { searchOpen: true })}
                  >
                    Search for more albums
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-line bg-panel p-3">
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <legend className="sr-only">Tracks per album</legend>
          {(
            [
              ['one', '1 track per album'],
              ['top5', 'Top 5 per album'],
              ['all', 'Full album'],
            ] as [TracksPerGame, string][]
          ).map(([value, label]) => (
            <label key={value} className="flex cursor-pointer select-none items-center gap-1.5">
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
          <span className="font-mono text-xs text-muted">
            {albumCount} album{albumCount === 1 ? '' : 's'}, {included.length} game
            {included.length === 1 ? '' : 's'}
          </span>
          <button
            onClick={submit}
            disabled={busy || included.length === 0}
            className="border-2 border-black/50 bg-spotify px-4 py-2 font-display font-semibold text-bg shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-all hover:bg-[#23d15f] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40 disabled:shadow-none"
          >
            {busy ? 'Building…' : 'Generate track list'}
          </button>
        </div>
      </div>
    </div>
  );
}
