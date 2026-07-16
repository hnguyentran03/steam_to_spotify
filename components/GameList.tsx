'use client';

import type { SteamGame } from '@/lib/types';

interface Props {
  games: SteamGame[];
  selected: Set<number>;
  onToggle(appId: number): void;
  onSetAll(on: boolean): void;
  onContinue(): void;
}

export default function GameList({ games, selected, onToggle, onSetAll, onContinue }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {games.length} games over 20 hours — {selected.size} selected
        </h2>
        <div className="flex gap-2 text-sm">
          <button className="underline" onClick={() => onSetAll(true)}>All</button>
          <button className="underline" onClick={() => onSetAll(false)}>None</button>
        </div>
      </div>
      <ul className="divide-y divide-zinc-200 rounded border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {games.map((g) => (
          <li key={g.appId} className="flex items-center gap-3 px-3 py-2">
            <input
              type="checkbox"
              checked={selected.has(g.appId)}
              onChange={() => onToggle(g.appId)}
              aria-label={`Include ${g.name}`}
            />
            {g.iconUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={g.iconUrl} alt="" className="h-6 w-6 rounded" />
            )}
            <span className="flex-1">{g.name}</span>
            <span className="text-sm text-zinc-500">{g.hoursPlayed} h</span>
          </li>
        ))}
      </ul>
      <button
        onClick={onContinue}
        disabled={selected.size === 0}
        className="self-end rounded bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        Find soundtracks →
      </button>
    </div>
  );
}
