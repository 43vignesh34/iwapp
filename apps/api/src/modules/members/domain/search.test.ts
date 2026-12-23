import { describe, expect, it } from 'vitest';
import { classifySearch } from './search.ts';

describe('classifySearch', () => {
  it('treats 4+ digits, with phone punctuation, as a phone search on the digits', () => {
    expect(classifySearch('98450')).toEqual({ kind: 'phone', digits: '98450' });
    expect(classifySearch('+91 98450 12345')).toEqual({ kind: 'phone', digits: '919845012345' });
    expect(classifySearch('(984) 50-1')).toEqual({ kind: 'phone', digits: '984501' });
  });

  it('treats fewer than 4 digits as text, so "108" does not list a third of all phones', () => {
    expect(classifySearch('108')).toEqual({ kind: 'text', text: '108' });
  });

  it('treats anything with letters or @ as text', () => {
    expect(classifySearch('radha')).toEqual({ kind: 'text', text: 'radha' });
    expect(classifySearch('radha108@gmail.com')).toEqual({
      kind: 'text',
      text: 'radha108@gmail.com',
    });
    expect(classifySearch('BV 1234')).toEqual({ kind: 'text', text: 'BV 1234' });
  });
});
