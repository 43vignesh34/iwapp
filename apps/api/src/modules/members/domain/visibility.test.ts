import type { Visibility } from '@iwapp/shared';
import { describe, expect, it } from 'vitest';
import { hiddenFor, hiddenInputs, mask } from './visibility.ts';

const open: Visibility = {
  contact: 'leaders',
  personal: 'leaders',
  work: 'leaders',
  spiritual: 'leaders',
};
const mixed: Visibility = {
  contact: 'admins',
  personal: 'private',
  work: 'leaders',
  spiritual: 'leaders',
};

describe('hiddenFor', () => {
  it('hides nothing from the member themselves, whatever they chose', () => {
    expect(hiddenFor('self', mixed, 'withdrawn')).toEqual([]);
  });

  it('hides only "private" groups from admins, even after withdrawal (they review it)', () => {
    expect(hiddenFor('admin', mixed, 'given')).toEqual(['personal']);
    expect(hiddenFor('admin', open, 'withdrawn')).toEqual([]);
  });

  it('shows leaders the groups left at "leaders"', () => {
    expect(hiddenFor('leader', open, 'given')).toEqual([]);
    expect(hiddenFor('leader', mixed, 'given')).toEqual(['contact', 'personal']);
  });

  it('hides every optional field and the notes from leaders once consent is withdrawn', () => {
    expect(hiddenFor('leader', open, 'withdrawn')).toEqual([
      'contact',
      'personal',
      'work',
      'spiritual',
      'notes',
    ]);
  });

  it('hides a minor’s contact details from leaders, not from admins (ADR 0024)', () => {
    expect(hiddenFor('leader', open, 'given', true)).toEqual(['contact']);
    expect(hiddenFor('admin', open, 'given', true)).toEqual([]);
  });

  it('treats "no consent recorded" like consent given (decided 2026-12-23)', () => {
    expect(hiddenFor('leader', open, 'none')).toEqual([]);
  });
});

describe('mask and hiddenInputs', () => {
  const profile = {
    displayName: 'Asha',
    phoneE164: '+919800000000',
    email: 'a@x.org',
    dob: '1990-01-01',
    notes: 'n',
  };

  it('blanks hidden groups and keeps basics', () => {
    expect(mask(profile, ['contact'])).toEqual({ ...profile, phoneE164: null, email: null });
    expect(mask(profile, ['notes'])).toEqual({ ...profile, notes: null });
  });

  it('names the body fields that fall in hidden groups', () => {
    expect(hiddenInputs({ phone: '9', hometown: 'Udupi', locality: 'Hoodi' }, ['contact'])).toEqual(
      ['phone'],
    );
    expect(hiddenInputs({ notes: 'x' }, ['notes'])).toEqual(['notes']);
    expect(
      hiddenInputs({ displayName: 'A' }, ['contact', 'personal', 'work', 'spiritual', 'notes']),
    ).toEqual([]);
  });
});
