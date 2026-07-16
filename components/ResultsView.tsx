'use client';

import { useState } from 'react';
import type { Track } from '@/lib/types';

interface Props {
  text: string;
  tracks: Track[];
  onRestart(): void;
}

export default function ResultsView({ text, tracks, onRestart }: Props) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');

  const byGame = new Map<string, Track[]>();
  for (const t of tracks) {
    const list = byGame.get(t.gameName) ?? [];
    list.push(t);
    byGame.set(t.gameName, list);
  }

  async function copy() {
    try {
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
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {tracks.length} tracks from {byGame.size} games
        </h2>
        <div className="flex gap-2">
          <button
            onClick={copy}
            className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white"
          >
            {copied === 'copied'
              ? 'Copied!'
              : copied === 'failed'
                ? 'Copy failed — select the text manually'
                : 'Copy track list'}
          </button>
          <button
            onClick={onRestart}
            className="rounded border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
          >
            Start over
          </button>
        </div>
      </div>

      {[...byGame.entries()].map(([game, ts]) => (
        <section key={game}>
          <h3 className="mb-1 font-medium">{game}</h3>
          <ul className="divide-y divide-zinc-200 rounded border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {ts.map((t) => (
              <li key={t.trackId} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1">
                  {t.name}
                  <span className="text-zinc-500"> — {t.artistNames.join(', ')}</span>
                </span>
                <span className="text-zinc-500">
                  {Math.floor(t.durationMs / 60000)}:
                  {String(Math.floor((t.durationMs % 60000) / 1000)).padStart(2, '0')}
                </span>
                <a
                  href={t.spotifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-600 underline"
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
