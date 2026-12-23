import { LEADER_ONLY_FIELDS, type UpdateMemberBody } from '@iwapp/shared';

/** The body's fields only a leader in scope or an admin may change (ADR 0020 #3). */
export function leaderOnlyFieldsIn(body: UpdateMemberBody): string[] {
  return LEADER_ONLY_FIELDS.filter((f) => body[f] !== undefined);
}

export type BirthProblem = 'DOB_IN_FUTURE' | 'YEAR_IN_FUTURE' | 'BIRTH_YEAR_MISMATCH';

/**
 * Date of birth and birth year (spec A7: age comes from the date; when only an approximate age is
 * known, the year alone is stored). Rules:
 * - a date of birth sets the birth year to its year;
 * - a birth year that disagrees with the date of birth (sent or already saved) is refused;
 * - nothing in the future.
 * Returns the dob/birthYear changes to save, or the problem.
 */
export function resolveBirth(
  body: Pick<UpdateMemberBody, 'dob' | 'birthYear' | 'kcSinceYear'>,
  saved: { dob: string | null; birthYear: number | null },
  today: string, // YYYY-MM-DD
): { changes: { dob?: string | null; birthYear?: number | null } } | { problem: BirthProblem } {
  const thisYear = Number(today.slice(0, 4));
  if (body.dob && body.dob > today) return { problem: 'DOB_IN_FUTURE' };
  if (
    (body.birthYear != null && body.birthYear > thisYear) ||
    (body.kcSinceYear != null && body.kcSinceYear > thisYear)
  ) {
    return { problem: 'YEAR_IN_FUTURE' };
  }

  const changes: { dob?: string | null; birthYear?: number | null } = {};
  if (body.dob !== undefined) changes.dob = body.dob;
  const dob = body.dob !== undefined ? body.dob : saved.dob;

  if (dob) {
    const fromDob = Number(dob.slice(0, 4));
    if (body.birthYear !== undefined && body.birthYear !== fromDob) {
      return { problem: 'BIRTH_YEAR_MISMATCH' };
    }
    if (body.dob !== undefined) changes.birthYear = fromDob; // the date decides the year
  } else if (body.birthYear !== undefined) {
    changes.birthYear = body.birthYear;
  }
  return { changes };
}
