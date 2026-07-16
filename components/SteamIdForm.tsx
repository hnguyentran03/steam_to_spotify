'use client';

import { useState } from 'react';

interface Props {
  busy: boolean;
  onSubmit(steamInput: string): void;
}

export default function SteamIdForm({ busy, onSubmit }: Props) {
  const [value, setValue] = useState('');

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value);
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
