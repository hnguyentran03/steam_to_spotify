import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mintDeleteToken, verifyDeleteToken } from '@/lib/delete-token';

beforeEach(() => {
  process.env.SPOTIFY_CLIENT_SECRET = 'test-secret';
});

afterEach(() => {
  delete process.env.SPOTIFY_CLIENT_SECRET;
});

describe('delete tokens', () => {
  it('round-trips a playlist id', () => {
    expect(verifyDeleteToken(mintDeleteToken('p1'))).toBe('p1');
  });

  it('rejects a token whose id was swapped', () => {
    const mac = mintDeleteToken('p1').split('.')[1];
    expect(verifyDeleteToken(`p2.${mac}`)).toBeNull();
  });

  it('rejects a tampered signature', () => {
    const token = mintDeleteToken('p1');
    const flipped = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
    expect(verifyDeleteToken(flipped)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    expect(verifyDeleteToken('')).toBeNull();
    expect(verifyDeleteToken('no-dot')).toBeNull();
    expect(verifyDeleteToken('bad/id.abcd')).toBeNull();
    expect(verifyDeleteToken('p1.nothex')).toBeNull();
  });

  it('rejects tokens minted under a different secret', () => {
    const token = mintDeleteToken('p1');
    process.env.SPOTIFY_CLIENT_SECRET = 'other-secret';
    expect(verifyDeleteToken(token)).toBeNull();
  });

  it('returns null when no secret is configured', () => {
    const token = mintDeleteToken('p1');
    delete process.env.SPOTIFY_CLIENT_SECRET;
    expect(verifyDeleteToken(token)).toBeNull();
  });
});
