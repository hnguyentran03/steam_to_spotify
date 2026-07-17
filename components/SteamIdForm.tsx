'use client';

import { useState } from 'react';

interface Props {
  busy: boolean;
  onSubmit(steamInput: string, minHours: number): void;
}

export default function SteamIdForm({ busy, onSubmit }: Props) {
  const [value, setValue] = useState('');
  const [hours, setHours] = useState('20');

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        const minHours = hours.trim() === '' ? 20 : Number(hours);
        onSubmit(value, Math.max(0, minHours));
      }}
    >
      <label htmlFor="steam-input" className="font-medium">
        Steam ID, vanity name, or profile URL
      </label>
      <input
        id="steam-input"
        className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        placeholder="e.g. 76561198000000001 or steamcommunity.com/id/you"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={busy}
      />
      <label htmlFor="min-hours" className="flex items-center gap-2 text-sm">
        <span>Only include games played more than</span>
        <input
          id="min-hours"
          type="number"
          min={0}
          step={1}
          className="w-20 rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          disabled={busy}
        />
        <span>hours</span>
      </label>
      <button
        type="submit"
        disabled={busy || !value.trim()}
        className="rounded bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {busy ? 'Looking up…' : 'Find my games'}
      </button>
      <p className="text-sm text-zinc-500">
        Your profile&apos;s “Game details” must be public. We only read playtime — no login needed.
      </p>
    </form>
  );
}
