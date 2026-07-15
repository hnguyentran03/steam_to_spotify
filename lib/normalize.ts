const EDITION_SUFFIX = new RegExp(
  String.raw`[\s:\-–]*(\b(game of the year|goty|definitive|enhanced|complete|deluxe|ultimate|anniversary|legendary|special|collector'?s)(\s+edition)?\b|\bedition\b|\b(remastered|remaster|redux|director'?s cut)\b)\s*$`,
  'i'
);

export function normalizeGameName(name: string): string {
  let out = name.replace(/[™®©]/g, '');
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(EDITION_SUFFIX, '');
  }
  return out.replace(/\s+/g, ' ').trim();
}
