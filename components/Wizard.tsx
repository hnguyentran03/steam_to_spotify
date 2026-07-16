'use client';

import { useState } from 'react';
import type { SteamGame } from '@/lib/types';
import GameList from './GameList';
import SteamIdForm from './SteamIdForm';

type Step = 'input' | 'games' | 'matching' | 'review' | 'results';

export default function Wizard() {
  const [step, setStep] = useState<Step>('input');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [games, setGames] = useState<SteamGame[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  async function loadGames(steamInput: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/steam/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ steamInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong.');
        return;
      }
      setGames(data.games);
      setSelected(new Set(data.games.map((g: SteamGame) => g.appId)));
      setStep('games');
    } catch {
      setError('Network error — please try again.');
    } finally {
      setBusy(false);
    }
  }

  function toggleGame(appId: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}
      {step === 'input' && <SteamIdForm busy={busy} onSubmit={loadGames} />}
      {step === 'games' && (
        <GameList
          games={games}
          selected={selected}
          onToggle={toggleGame}
          onSetAll={(on) => setSelected(on ? new Set(games.map((g) => g.appId)) : new Set())}
          onContinue={() => setStep('matching')}
        />
      )}
      {step === 'matching' && <p>Matching soundtracks… (coming in Task 12)</p>}
      {step === 'review' && <p>Review (coming in Task 12)</p>}
      {step === 'results' && <p>Results (coming in Task 13)</p>}
    </div>
  );
}
