export type SteamIdInput =
  | { kind: 'steamid64'; value: string }
  | { kind: 'vanity'; value: string }
  | { kind: 'invalid'; value: string };

const STEAMID64 = /^7656\d{13}$/;
const VANITY = /^[\w-]{2,32}$/;

export function parseSteamInput(raw: string): SteamIdInput {
  const input = raw.trim();
  if (input === '') return { kind: 'invalid', value: input };

  const urlMatch = input.match(
    /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([^/?#]+)/i
  );
  if (urlMatch) {
    const kind = urlMatch[1].toLowerCase();
    const value = urlMatch[2];
    if (kind === 'profiles') {
      return STEAMID64.test(value)
        ? { kind: 'steamid64', value }
        : { kind: 'invalid', value };
    }
    return VANITY.test(value) ? { kind: 'vanity', value } : { kind: 'invalid', value };
  }

  if (STEAMID64.test(input)) return { kind: 'steamid64', value: input };
  if (/^\d{17}$/.test(input)) return { kind: 'invalid', value: input };
  if (VANITY.test(input)) return { kind: 'vanity', value: input };
  return { kind: 'invalid', value: input };
}
