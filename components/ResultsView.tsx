'use client';

import { useState } from 'react';
import { trackListExport } from '@/lib/delivery/track-list-export';
import type { Track } from '@/lib/types';

interface Props {
  tracks: Track[];
  onRestart(): void;
}

export default function ResultsView({ tracks, onRestart }: Props) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(tracks.map((_, i) => i))
  );

  // Group by game while keeping each track's index in the original array —
  // indices are the selection keys (trackIds can repeat across albums).
  const byGame = new Map<string, { track: Track; index: number }[]>();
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

  async function copy() {
    try {
      // Delivery abstraction: swap trackListExport for a bot-account
      // playlist implementation later; it always gets the current selection.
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
            onClick={copy}
            disabled={selected.size === 0}
            className="border-2 border-black/50 bg-spotify px-4 py-2 font-display text-sm font-semibold text-bg shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-all hover:bg-[#23d15f] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40 disabled:shadow-none"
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

      {[...byGame.entries()].map(([game, entries]) => (
        <section key={game}>
          <h3 className="mb-1 font-display font-semibold">{game}</h3>
          <ul className="divide-y divide-line border-2 border-line bg-panel">
            {entries.map(({ track: t, index }) => (
              <li
                key={index}
                className={`flex items-center gap-3 px-3 py-2 text-sm ${selected.has(index) ? '' : 'opacity-50'}`}
              >
                <input
                  type="checkbox"
                  className="shrink-0"
                  checked={selected.has(index)}
                  onChange={() => toggle(index)}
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
                  className="text-spotify underline"
                >
                  Open
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
