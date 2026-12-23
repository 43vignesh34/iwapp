/**
 * Is this person a minor, or possibly one (spec §6 Minors, ADR 0024)? With a date of birth, under
 * 18 today. With only a birth year the exact age is unknown, so err towards protecting them: a
 * minor while they could still be 17 (this year − birth year ≤ 18). Unknown age: not a minor.
 */
export function isMinor(dob: string | null, birthYear: number | null, today: string): boolean {
  if (dob) {
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    const eighteenth = `${String(Number(dob.slice(0, 4)) + 18)}${dob.slice(4)}`;
    return eighteenth > `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  if (birthYear !== null) return Number(today.slice(0, 4)) - birthYear <= 18;
  return false;
}
