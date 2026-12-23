import { describe, expect, it } from 'vitest';
import { birthLabel } from './MemberProfile';

describe('birthLabel', () => {
  const today = new Date('2026-12-23T12:00:00');

  it('shows the date and the age, counting this year’s birthday only once it has passed', () => {
    expect(birthLabel('1992-03-14', 1992, today)).toBe('14 Mar 1992 (34)');
    expect(birthLabel('1992-12-24', 1992, today)).toBe('24 Dec 1992 (33)');
  });

  it('says "about" when only the year is known, and nothing when neither is', () => {
    expect(birthLabel(null, 1985, today)).toBe('about 1985');
    expect(birthLabel(null, null, today)).toBeNull();
  });
});
