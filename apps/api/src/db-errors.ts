/** Postgres unique_violation: which constraint or index fired, if that's what the error is. */
export function uniqueViolation(error: unknown): string | undefined {
  const cause = (error as { cause?: { code?: string; constraint?: string } }).cause;
  return cause?.code === '23505' ? cause.constraint : undefined;
}
