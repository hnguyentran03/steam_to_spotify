import { describe, expect, it } from 'vitest';
import { chunk } from '@/lib/chunk';

describe('chunk', () => {
  it('splits into groups of size', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it('returns [] for empty input', () => {
    expect(chunk([], 5)).toEqual([]);
  });
  it('returns one group when size exceeds length', () => {
    expect(chunk([1, 2], 10)).toEqual([[1, 2]]);
  });
});
