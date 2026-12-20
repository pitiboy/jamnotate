import { describe, expect, it } from 'vitest';
import { VERSION } from '../../src/version';

describe('version', () => {
  it('falls back to a dev version outside the build', () => {
    expect(VERSION).toBe('0.0.0-dev');
  });
});
