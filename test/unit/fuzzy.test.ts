import { describe, expect, it } from 'vitest';
import { bestMatches, bitapSearch, levenshtein, similarity } from '../../src/anchoring/fuzzy';

describe('bitapSearch', () => {
  it('finds exact matches with zero errors', () => {
    const m = bitapSearch('abc the cat sat', 'cat', 0);
    expect(m).toEqual([{ end: 10, errors: 0 }]);
  });

  it('finds substitutions, insertions and deletions', () => {
    expect(bestMatches(bitapSearch('a kitten here', 'kitxen', 1), 1, 1)[0]).toEqual({ end: 7, errors: 1 });
    expect(bestMatches(bitapSearch('a kiten here', 'kitten', 1), 1, 1)[0]?.errors).toBe(1);
    expect(bestMatches(bitapSearch('a kittten here', 'kitten', 1), 1, 1)[0]?.errors).toBe(1);
  });

  it('respects the error limit', () => {
    expect(bitapSearch('zzzzzz', 'abc', 1)).toEqual([]);
  });

  it('rejects patterns longer than 31 characters', () => {
    expect(() => bitapSearch('x', 'y'.repeat(32), 1)).toThrow(RangeError);
  });
});

describe('levenshtein', () => {
  it('computes edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(similarity('abcd', 'abcd')).toBe(1);
    expect(similarity('abcd', 'abce')).toBe(0.75);
  });
});
