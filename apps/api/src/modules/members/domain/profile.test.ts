import { describe, expect, it } from 'vitest';
import { leaderOnlyFieldsIn, resolveBirth } from './profile.ts';

const TODAY = '2026-12-23';
const none = { dob: null, birthYear: null };

describe('resolveBirth', () => {
  it('a date of birth also sets the birth year', () => {
    expect(resolveBirth({ dob: '1990-05-04' }, none, TODAY)).toEqual({
      changes: { dob: '1990-05-04', birthYear: 1990 },
    });
  });

  it('a birth year alone is kept when no date is known (approximate age, spec A7)', () => {
    expect(resolveBirth({ birthYear: 1985 }, none, TODAY)).toEqual({
      changes: { birthYear: 1985 },
    });
  });

  it('refuses a birth year that disagrees with the date, sent or saved', () => {
    expect(resolveBirth({ dob: '1990-05-04', birthYear: 1991 }, none, TODAY)).toEqual({
      problem: 'BIRTH_YEAR_MISMATCH',
    });
    expect(
      resolveBirth({ birthYear: 1991 }, { dob: '1990-05-04', birthYear: 1990 }, TODAY),
    ).toEqual({ problem: 'BIRTH_YEAR_MISMATCH' });
  });

  it('clearing the date keeps the approximate year unless that is cleared too', () => {
    expect(resolveBirth({ dob: null }, { dob: '1990-05-04', birthYear: 1990 }, TODAY)).toEqual({
      changes: { dob: null },
    });
    expect(
      resolveBirth({ dob: null, birthYear: null }, { dob: '1990-05-04', birthYear: 1990 }, TODAY),
    ).toEqual({ changes: { dob: null, birthYear: null } });
  });

  it('refuses dates and years in the future', () => {
    expect(resolveBirth({ dob: '2027-01-01' }, none, TODAY)).toEqual({ problem: 'DOB_IN_FUTURE' });
    expect(resolveBirth({ birthYear: 2027 }, none, TODAY)).toEqual({ problem: 'YEAR_IN_FUTURE' });
    expect(resolveBirth({ kcSinceYear: 2030 }, none, TODAY)).toEqual({ problem: 'YEAR_IN_FUTURE' });
  });
});

describe('leaderOnlyFieldsIn', () => {
  it('names the leader-only fields a body touches, and nothing else', () => {
    expect(leaderOnlyFieldsIn({ phone: '98765 43210', hometown: 'Udupi' })).toEqual([]);
    expect(leaderOnlyFieldsIn({ notes: 'Prefers Sunday calls', workplace: null })).toEqual([
      'workplace',
      'notes',
    ]);
  });
});
