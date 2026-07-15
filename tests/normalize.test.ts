import { describe, expect, it } from 'vitest';
import { normalizeGameName } from '@/lib/normalize';

describe('normalizeGameName', () => {
  it('strips trademark symbols', () => {
    expect(normalizeGameName('ELDEN RING™')).toBe('ELDEN RING');
  });

  it('strips Game of the Year Edition', () => {
    expect(normalizeGameName('The Witcher 3: Wild Hunt - Game of the Year Edition')).toBe(
      'The Witcher 3: Wild Hunt'
    );
  });

  it('strips Definitive Edition', () => {
    expect(normalizeGameName('Ori and the Blind Forest: Definitive Edition')).toBe(
      'Ori and the Blind Forest'
    );
  });

  it('strips Remastered', () => {
    expect(normalizeGameName('Dark Souls: Remastered')).toBe('Dark Souls');
  });

  it('strips stacked suffixes', () => {
    expect(normalizeGameName('Skyrim Special Edition Remastered')).toBe('Skyrim');
  });

  it('collapses whitespace', () => {
    expect(normalizeGameName('Half-Life   2')).toBe('Half-Life 2');
  });

  it('leaves normal names alone', () => {
    expect(normalizeGameName('Hades')).toBe('Hades');
  });
});
