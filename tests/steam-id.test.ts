import { describe, expect, it } from 'vitest';
import { parseSteamInput } from '@/lib/steam-id';

describe('parseSteamInput', () => {
  it('accepts a bare steamID64', () => {
    expect(parseSteamInput('76561198000000001')).toEqual({
      kind: 'steamid64',
      value: '76561198000000001',
    });
  });

  it('trims whitespace', () => {
    expect(parseSteamInput('  76561198000000001  ').kind).toBe('steamid64');
  });

  it('extracts steamID64 from a /profiles/ URL', () => {
    expect(
      parseSteamInput('https://steamcommunity.com/profiles/76561198000000001')
    ).toEqual({ kind: 'steamid64', value: '76561198000000001' });
  });

  it('extracts vanity name from an /id/ URL with trailing slash', () => {
    expect(parseSteamInput('https://steamcommunity.com/id/gabelogannewell/')).toEqual({
      kind: 'vanity',
      value: 'gabelogannewell',
    });
  });

  it('handles URLs without protocol', () => {
    expect(parseSteamInput('steamcommunity.com/id/somebody').kind).toBe('vanity');
  });

  it('treats a plain word as a vanity name', () => {
    expect(parseSteamInput('gabelogannewell')).toEqual({
      kind: 'vanity',
      value: 'gabelogannewell',
    });
  });

  it('rejects empty input', () => {
    expect(parseSteamInput('   ').kind).toBe('invalid');
  });

  it('rejects a /profiles/ URL with a non-numeric id', () => {
    expect(parseSteamInput('https://steamcommunity.com/profiles/notanid').kind).toBe('invalid');
  });

  it('rejects a 17-digit number not starting with 7656 as vanity-impossible', () => {
    expect(parseSteamInput('12345678901234567').kind).toBe('invalid');
  });
});
