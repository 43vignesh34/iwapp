import { describe, expect, it } from 'vitest';
import { isMinor } from './minor.ts';

const TODAY = '2026-12-23';

describe('isMinor', () => {
  it('uses the date of birth when known: 18 on the birthday, not before', () => {
    expect(isMinor('2008-12-23', 2008, TODAY)).toBe(false); // 18 today
    expect(isMinor('2008-12-24', 2008, TODAY)).toBe(true); // 18 tomorrow
    expect(isMinor('1990-01-01', 1990, TODAY)).toBe(false);
  });

  it('with only a birth year, counts anyone who could still be 17', () => {
    expect(isMinor(null, 2008, TODAY)).toBe(true); // 17 or 18
    expect(isMinor(null, 2007, TODAY)).toBe(false); // 18 or 19
  });

  it('unknown age is not treated as a minor', () => {
    expect(isMinor(null, null, TODAY)).toBe(false);
  });
});
