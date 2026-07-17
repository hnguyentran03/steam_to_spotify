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
      className="flex flex-col gap-3 border-2 border-line bg-panel p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        const minHours = hours.trim() === '' ? 20 : Number(hours);
        onSubmit(value, Math.max(0, minHours));
      }}
    >
      <label htmlFor="steam-input" className="font-display font-semibold">
        Steam ID, vanity name, or profile URL
      </label>
      <input
        id="steam-input"
        className="border-2 border-line bg-bg px-3 py-2 placeholder:text-muted/60"
        placeholder="e.g. 76561198000000001 or steamcommunity.com/id/you"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={busy}
      />
      <label htmlFor="min-hours" className="flex items-center gap-2 text-sm text-muted">
        <span>Only include games played more than</span>
        <input
          id="min-hours"
          type="number"
          min={0}
          step={1}
          className="w-20 border-2 border-line bg-bg px-2 py-1 font-mono text-ink"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          disabled={busy}
        />
        <span>hours</span>
      </label>
      <button
        type="submit"
        disabled={busy || !value.trim()}
        className="border-2 border-black/50 bg-steam px-4 py-2 font-display font-semibold text-bg shadow-[3px_3px_0_rgba(0,0,0,0.5)] transition-all hover:bg-[#7fccf7] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40 disabled:shadow-none"
      >
        {busy ? 'Looking up…' : 'Find my games'}
      </button>
      <p className="text-sm text-muted">
        Your profile&apos;s “Game details” must be public. We only read playtime — no login
        needed.
      </p>
    </form>
  );
}
