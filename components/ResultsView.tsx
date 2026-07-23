'use client';

import { Fragment, useState } from 'react';
import { trackListExport } from '@/lib/delivery/track-list-export';
import type { Track } from '@/lib/types';

interface Props {
  tracks: Track[];
  onRestart(): void;
}

type Entry = { track: Track; index: number };

// Tracks arrive album-by-album, so contiguous runs of the same albumName are
// exactly the album groups (and duplicate names on distinct runs stay apart).
function groupByAlbum(entries: Entry[]): { albumName: string; entries: Entry[] }[] {
  const groups: { albumName: string; entries: Entry[] }[] = [];
  for (const e of entries) {
    const last = groups[groups.length - 1];
    if (last && last.albumName === e.track.albumName) last.entries.push(e);
    else groups.push({ albumName: e.track.albumName, entries: [e] });
  }
  return groups;
}

type DeletePhase = 'idle' | 'confirm' | 'busy' | 'failed';

type PlaylistState =
  | { status: 'idle' }
  | { status: 'busy' }
  | {
      status: 'done';
      url: string;
      name: string;
      deleteToken: string | null;
      deletePhase: DeletePhase;
    }
  | { status: 'deleted' }
  | { status: 'failed'; message: string };

export default function ResultsView({ tracks, onRestart }: Props) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [playlist, setPlaylist] = useState<PlaylistState>({ status: 'idle' });
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(tracks.map((_, i) => i))
  );

  // Group by game while keeping each track's index in the original array —
  // indices are the selection keys (trackIds can repeat across albums).
  const byGame = new Map<string, Entry[]>();
  tracks.forEach((track, index) => {
    const list = byGame.get(track.gameName) ?? [];
    list.push({ track, index });
    byGame.set(track.gameName, list);
  });

  function toggle(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function createPlaylist() {
    setPlaylist({ status: 'busy' });
    try {
      const res = await fetch('/api/spotify/playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tracks: tracks.filter((_, i) => selected.has(i)) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPlaylist({ status: 'failed', message: data.error ?? 'Failed to create the playlist.' });
        return;
      }
      setPlaylist({
        status: 'done',
        url: data.url,
        name: data.name,
        deleteToken: typeof data.deleteToken === 'string' ? data.deleteToken : null,
        deletePhase: 'idle',
      });
    } catch {
      setPlaylist({ status: 'failed', message: 'Network error — please try again.' });
    }
  }

  async function deletePlaylist() {
    if (playlist.status !== 'done' || !playlist.deleteToken) return;
    if (playlist.deletePhase === 'idle') {
      setPlaylist({ ...playlist, deletePhase: 'confirm' });
      return;
    }
    const token = playlist.deleteToken;
    setPlaylist({ ...playlist, deletePhase: 'busy' });
    try {
      const res = await fetch('/api/spotify/playlist', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) {
        setPlaylist((prev) =>
          prev.status === 'done' && prev.deleteToken === token
            ? { ...prev, deletePhase: 'failed' }
            : prev
        );
        return;
      }
      setPlaylist((prev) =>
        prev.status === 'done' && prev.deleteToken === token ? { status: 'deleted' } : prev
      );
    } catch {
      setPlaylist((prev) =>
        prev.status === 'done' && prev.deleteToken === token
          ? { ...prev, deletePhase: 'failed' }
          : prev
      );
    }
  }

  async function copy() {
    try {
      const { text } = await trackListExport.deliver(
        tracks.filter((_, i) => selected.has(i))
      );
      await navigator.clipboard.writeText(text);
      setCopied('copied');
      setTimeout(() => setCopied('idle'), 2000);
    } catch {
      setCopied('failed');
      setTimeout(() => setCopied('idle'), 4000);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">
          {selected.size} of {tracks.length} tracks selected —{' '}
          <span className="text-muted">{byGame.size} games</span>
        </h2>
        <div className="flex items-center gap-3">
          <button
            className="text-sm text-muted underline hover:text-ink"
            onClick={() => setSelected(new Set(tracks.map((_, i) => i)))}
          >
            All
          </button>
          <button
            className="text-sm text-muted underline hover:text-ink"
            onClick={() => setSelected(new Set())}
          >
            None
          </button>
          <button
            onClick={createPlaylist}
            disabled={selected.size === 0 || playlist.status === 'busy'}
            className="border-2 border-black/50 bg-spotify px-4 py-2 font-display text-sm font-semibold text-bg shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-all hover:bg-[#23d15f] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40 disabled:shadow-none"
          >
            {playlist.status === 'busy' ? 'Creating…' : 'Create Spotify playlist'}
          </button>
          <button
            onClick={copy}
            disabled={selected.size === 0}
            className="border-2 border-line px-4 py-2 text-sm text-muted transition-colors hover:border-muted hover:text-ink"
          >
            {copied === 'copied'
              ? 'Copied!'
              : copied === 'failed'
                ? 'Copy failed — try again'
                : 'Copy track list'}
          </button>
          <button
            onClick={onRestart}
            className="border-2 border-line px-4 py-2 text-sm text-muted transition-colors hover:border-muted hover:text-ink"
          >
            Start over
          </button>
        </div>
      </div>

      {playlist.status === 'done' && (
        <p className="flex flex-wrap items-center gap-x-2 border-2 border-spotify/50 bg-spotify/10 px-3 py-2 text-sm">
          <span>
            Playlist created:{' '}
            <a
              href={playlist.url}
              target="_blank"
              rel="noreferrer"
              className="text-spotify underline"
            >
              {playlist.name}
            </a>{' '}
            — anyone with the link can open or save it.
          </span>
          {playlist.deleteToken && (
            <button
              onClick={deletePlaylist}
              disabled={playlist.deletePhase === 'busy'}
              className="text-muted underline hover:text-red-300 disabled:opacity-40"
            >
              {playlist.deletePhase === 'confirm'
                ? 'Delete — are you sure?'
                : playlist.deletePhase === 'busy'
                  ? 'Deleting…'
                  : playlist.deletePhase === 'failed'
                    ? 'Delete failed — try again'
                    : 'Delete playlist'}
            </button>
          )}
        </p>
      )}
      {playlist.status === 'deleted' && (
        <p className="border-2 border-line bg-panel px-3 py-2 text-sm text-muted">
          Playlist deleted.
        </p>
      )}
      {playlist.status === 'failed' && (
        <p
          role="alert"
          className="border-2 border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
        >
          {playlist.message}
        </p>
      )}

      {[...byGame.entries()].map(([game, entries]) => (
        <section key={game}>
          <h3 className="mb-1 font-display font-semibold">{game}</h3>
          <ul className="divide-y divide-line border-2 border-line bg-panel">
            {groupByAlbum(entries).map((g) => (
              <Fragment key={g.entries[0].index}>
                <li className="bg-bg/60 px-3 py-1 font-display text-[11px] font-semibold uppercase tracking-widest text-muted">
                  {g.albumName}
                </li>
                {g.entries.map(({ track: t, index }) => (
                  // The row itself toggles; a label can't wrap the Open link, so
                  // the link and checkbox stop the click from reaching the row.
                  <li
                    key={index}
                    onClick={() => toggle(index)}
                    className={`flex cursor-pointer select-none items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-bg/40 ${selected.has(index) ? '' : 'opacity-50'}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(index)}
                      onChange={() => toggle(index)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Include ${t.name}`}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {t.name}
                      <span className="text-muted"> — {t.artistNames.join(', ')}</span>
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {Math.floor(t.durationMs / 60000)}:
                      {String(Math.floor((t.durationMs % 60000) / 1000)).padStart(2, '0')}
                    </span>
                    <a
                      href={t.spotifyUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-spotify underline"
                    >
                      Open
                    </a>
                  </li>
                ))}
              </Fragment>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
