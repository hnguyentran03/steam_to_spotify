'use client';

import { useState } from 'react';
import type { GameMatch, SteamGame, Track, TracksPerGame } from '@/lib/types';
import { chunk } from '@/lib/chunk';
import { trackListExport } from '@/lib/delivery/track-list-export';
import GameList from './GameList';
import ResultsView from './ResultsView';
import ReviewScreen from './ReviewScreen';
import SteamIdForm from './SteamIdForm';

type Step = 'input' | 'games' | 'matching' | 'review' | 'results';

export default function Wizard() {
  const [step, setStep] = useState<Step>('input');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [games, setGames] = useState<SteamGame[]>([]);
  const [minHours, setMinHours] = useState(20);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [matches, setMatches] = useState<GameMatch[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<{ text: string; tracks: Track[] } | null>(null);

  async function loadGames(steamInput: string, hours: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/steam/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ steamInput, minHours: hours }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong.');
        return;
      }
      setGames(data.games);
      setMinHours(hours);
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

  async function runMatching() {
    const chosen = games.filter((g) => selected.has(g.appId));
    setStep('matching');
    setError(null);
    setProgress({ done: 0, total: chosen.length });
    const all: GameMatch[] = [];
    for (const group of chunk(chosen, 5)) {
      try {
        const res = await fetch('/api/spotify/match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ games: group.map((g) => g.name) }),
        });
        if (!res.ok) throw new Error(`match request failed: ${res.status}`);
        const data = await res.json();
        all.push(...data.results);
      } catch {
        all.push(...group.map((g) => ({ gameName: g.name, candidates: [], error: true })));
      }
      setProgress((p) => ({ ...p, done: Math.min(p.done + group.length, p.total) }));
    }
    setMatches(all);
    setStep('review');
  }

  async function generateTracks(
    selections: { gameName: string; albumId: string; albumName: string }[],
    mode: TracksPerGame
  ) {
    setBusy(true);
    setError(null);
    try {
      const tracks: Track[] = [];
      for (const group of chunk(selections, 5)) {
        const res = await fetch('/api/spotify/tracks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ selections: group, mode }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? 'Failed to fetch tracks. Try again.');
          return;
        }
        tracks.push(...data.tracks);
      }
      // Delivery abstraction: swap trackListExport for a bot-account
      // playlist implementation later without touching this flow.
      const delivered = await trackListExport.deliver(tracks);
      setResult({ text: delivered.text, tracks });
      setStep('results');
    } catch {
      setError('Network error — please try again.');
    } finally {
      setBusy(false);
    }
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
          minHours={minHours}
          selected={selected}
          onToggle={toggleGame}
          onSetAll={(on) => setSelected(on ? new Set(games.map((g) => g.appId)) : new Set())}
          onContinue={runMatching}
        />
      )}
      {step === 'matching' && (
        <div className="flex flex-col gap-2">
          <p>Searching Spotify for official soundtracks…</p>
          <div className="h-2 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '0%' }}
            />
          </div>
          <p className="text-sm text-zinc-500">
            {progress.done} / {progress.total} games
          </p>
        </div>
      )}
      {step === 'review' && (
        <ReviewScreen matches={matches} busy={busy} onGenerate={generateTracks} />
      )}
      {step === 'results' && result && (
        <ResultsView
          text={result.text}
          tracks={result.tracks}
          onRestart={() => {
            setResult(null);
            setMatches([]);
            setGames([]);
            setSelected(new Set());
            setError(null);
            setStep('input');
          }}
        />
      )}
    </div>
  );
}
