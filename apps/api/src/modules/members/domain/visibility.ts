import {
  FIELD_GROUPS,
  GROUP_OF_FIELD,
  GROUP_OF_INPUT,
  type ConsentState,
  type FieldGroup,
  type Visibility,
} from '@iwapp/shared';

/** Who is looking at a profile, as far as visibility is concerned (ADR 0023). */
export type Viewer = 'self' | 'admin' | 'leader';
export type Hidden = FieldGroup | 'notes';

/**
 * What this viewer may NOT see (spec §6 "See contact and personal fields", ADR 0023):
 * - the member sees everything about themselves;
 * - admins see everything the member hasn't made `private`;
 * - leaders in scope see groups left at `leaders`, and notes; after consent is withdrawn, none of
 *   the optional fields and no notes (journey 6).
 * No consent recorded yet changes nothing (decided 2026-12-23): profiles are flagged instead.
 */
export function hiddenFor(
  viewer: Viewer,
  visibility: Visibility,
  consent: ConsentState['status'],
  minor = false,
): Hidden[] {
  if (viewer === 'self') return [];
  if (viewer === 'admin') return FIELD_GROUPS.filter((g) => visibility[g] === 'private');
  if (consent === 'withdrawn') return [...FIELD_GROUPS, 'notes'];
  // A minor's contact details are for admins only (spec §6 Minors, ADR 0024).
  return FIELD_GROUPS.filter((g) => visibility[g] !== 'leaders' || (minor && g === 'contact'));
}

/** Blanks the profile fields of hidden groups (and notes) for this viewer. */
export function mask<T extends Record<string, unknown>>(profile: T, hidden: readonly Hidden[]): T {
  const out: Record<string, unknown> = { ...profile };
  for (const [field, group] of Object.entries(GROUP_OF_FIELD)) {
    if (hidden.includes(group) && field in out) out[field] = null;
  }
  if (hidden.includes('notes') && 'notes' in out) out.notes = null;
  return out as T;
}

/** Body fields the viewer can't see, so mustn't change blind (403 FIELD_HIDDEN). */
export function hiddenInputs(body: Record<string, unknown>, hidden: readonly Hidden[]): string[] {
  return Object.keys(body).filter((key) => {
    if (body[key] === undefined) return false;
    if (key === 'notes') return hidden.includes('notes');
    const group = (GROUP_OF_INPUT as Record<string, FieldGroup | undefined>)[key];
    return group !== undefined && hidden.includes(group);
  });
}
