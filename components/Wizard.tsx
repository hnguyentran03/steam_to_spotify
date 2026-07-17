'use client';

import { useState } from 'react';
import type { GameMatch, ReviewMatch, SteamGame, Track, TracksPerGame } from '@/lib/types';
import { chunk } from '@/lib/chunk';
import GameList from './GameList';
import ResultsView from './ResultsView';
import ReviewScreen from './ReviewScreen';
import SteamIdForm from './SteamIdForm';

type Step = 'input' | 'games' | 'matching' | 'review' | 'results';

// The rail's color walks from Steam blue to Spotify green — the same journey
// the user's data takes. Stops are linear interpolations between the two.
const RAIL = [
  { label: 'Library', color: '#66c0f4' },
  { label: 'Games', color: '#54becc' },
  { label: 'Match', color: '#42bda4' },
  { label: 'Review', color: '#2fbb7c' },
  { label: 'Tracklist', color: '#1db954' },
];
const STEP_INDEX: Record<Step, number> = {
  input: 0,
  games: 1,
  matching: 2,
  review: 3,
  results: 4,
};

function StepRail({ step }: { step: Step }) {
  const current = STEP_INDEX[step];
  return (
    <ol
      aria-label="Progress"
      className="flex gap-1.5 font-display text-[11px] font-semibold uppercase tracking-widest"
    >
      {RAIL.map((s, i) => {
        const active = i === current;
        const done = i < current;
        return (
          <li key={s.label} className="min-w-0 flex-1">
            <span
              className="block h-1"
              style={{
                background: done || active ? s.color : 'var(--line)',
                opacity: done ? 0.4 : 1,
              }}
            />
            <span
              className={`mt-1.5 gap-1 ${active ? 'block whitespace-nowrap' : 'hidden truncate text-muted sm:block'}`}
              style={active ? { color: s.color } : undefined}
            >
              <span className="font-mono">{String(i + 1).padStart(2, '0')}</span>{' '}
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Wizard() {
  const [step, setStep] = useState<Step>('input');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [games, setGames] = useState<SteamGame[]>([]);
  const [minHours, setMinHours] = useState(20);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [matches, setMatches] = useState<ReviewMatch[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<Track[] | null>(null);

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
    const all: ReviewMatch[] = [];
    for (const group of chunk(chosen, 5)) {
      try {
        const res = await fetch('/api/spotify/match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ games: group.map((g) => g.name) }),
        });
        if (!res.ok) throw new Error(`match request failed: ${res.status}`);
        const data = await res.json();
        // The route returns one result per input name, in order — that
        // ordering is what lets us join each result back to its appId.
        const results = data.results as GameMatch[];
        if (!Array.isArray(results) || results.length !== group.length) {
          throw new Error('match response shape mismatch');
        }
        all.push(...results.map((r, i) => ({ ...r, appId: group[i].appId })));
      } catch {
        all.push(
          ...group.map((g) => ({ appId: g.appId, gameName: g.name, candidates: [], error: true }))
        );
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
      // A failed chunk (or a failed game within a chunk) shouldn't discard
      // tracks already fetched — collect failures and report them instead.
      const tracks: Track[] = [];
      const failed = new Set<string>();
      let lastError: string | null = null;
      for (const group of chunk(selections, 5)) {
        try {
          const res = await fetch('/api/spotify/tracks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ selections: group, mode }),
          });
          const data = await res.json();
          if (!res.ok) {
            if (typeof data.error === 'string') lastError = data.error;
            throw new Error(`tracks request failed: ${res.status}`);
          }
          tracks.push(...data.tracks);
          for (const name of data.failed ?? []) failed.add(name);
        } catch {
          for (const s of group) failed.add(s.gameName);
        }
      }
      if (tracks.length === 0) {
        setError(lastError ?? 'Failed to fetch tracks. Try again.');
        return;
      }
      setResult(tracks);
      setStep('results');
      if (failed.size > 0) {
        setError(
          `Couldn't fetch tracks for: ${[...failed].join(', ')}. They're not included below.`
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <StepRail step={step} />
      {error && (
        <p
          role="alert"
          className="border-2 border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300"
        >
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
          <div className="h-4 w-full overflow-hidden border-2 border-line bg-panel p-0.5">
            <div
              className="relative h-full overflow-hidden transition-all"
              style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '0%' }}
            >
              <div className="h-full bg-gradient-to-r from-steam to-spotify" />
              {/* Segment mask: turns the smooth fill into health-bar blocks. */}
              <div
                aria-hidden
                className="absolute inset-0"
                style={{
                  background:
                    'repeating-linear-gradient(90deg, transparent 0 8px, var(--panel) 8px 10px)',
                }}
              />
            </div>
          </div>
          <p className="font-mono text-sm text-muted">
            {progress.done} / {progress.total} games
          </p>
        </div>
      )}
      {step === 'review' && (
        <ReviewScreen matches={matches} busy={busy} onGenerate={generateTracks} />
      )}
      {step === 'results' && result && (
        <ResultsView
          tracks={result}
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
