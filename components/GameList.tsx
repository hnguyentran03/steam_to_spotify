'use client';

import type { SteamGame } from '@/lib/types';

interface Props {
  games: SteamGame[];
  minHours: number;
  selected: Set<number>;
  onToggle(appId: number): void;
  onSetAll(on: boolean): void;
  onContinue(): void;
}

export default function GameList({ games, minHours, selected, onToggle, onSetAll, onContinue }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">
          {games.length} games with {minHours}+ hours —{' '}
          <span className="text-muted">{selected.size} selected</span>
        </h2>
        <div className="flex gap-3 text-sm">
          <button className="text-muted underline hover:text-ink" onClick={() => onSetAll(true)}>
            All
          </button>
          <button className="text-muted underline hover:text-ink" onClick={() => onSetAll(false)}>
            None
          </button>
        </div>
      </div>
      <ul className="divide-y divide-line border-2 border-line bg-panel">
        {games.map((g) => (
          <li key={g.appId}>
            <label
              className={`flex cursor-pointer select-none items-center gap-3 px-3 py-2 transition-colors hover:bg-bg/40 ${selected.has(g.appId) ? '' : 'opacity-50'}`}
            >
              <input
                type="checkbox"
                checked={selected.has(g.appId)}
                onChange={() => onToggle(g.appId)}
                aria-label={`Include ${g.name}`}
              />
              {g.iconUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={g.iconUrl} alt="" className="h-6 w-6 shrink-0 [image-rendering:pixelated]" />
              )}
              <span className="min-w-0 flex-1 break-words">{g.name}</span>
              <span className="font-mono text-sm text-muted">{g.hoursPlayed} h</span>
            </label>
          </li>
        ))}
      </ul>
      <button
        onClick={onContinue}
        disabled={selected.size === 0}
        className="self-end border-2 border-black/50 bg-spotify px-4 py-2 font-display font-semibold text-bg shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-all hover:bg-[#23d15f] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40 disabled:shadow-none"
      >
        Find soundtracks →
      </button>
    </div>
  );
}
