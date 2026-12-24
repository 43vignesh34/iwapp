import { describe, expect, it } from 'vitest';
import { scrub, stripQuery } from './scrub';

describe('scrub', () => {
  it('strips query strings and fragments from URLs, at any depth', () => {
    const item = {
      meta: { page: { url: 'https://app.example/members?q=98450%2012345' } },
      payload: { attributes: { 'http.url': '/api/v1/members?q=radha&limit=30', spans: ['/x#y'] } },
    };
    expect(scrub(item)).toEqual({
      meta: { page: { url: 'https://app.example/members' } },
      payload: { attributes: { 'http.url': '/api/v1/members', spans: ['/x'] } },
    });
  });

  it('leaves other strings, numbers and paths without a query alone', () => {
    expect(scrub({ msg: 'Why? Because.', n: 3, path: '/members/0193a000' })).toEqual({
      msg: 'Why? Because.',
      n: 3,
      path: '/members/0193a000',
    });
    expect(stripQuery('/profile')).toBe('/profile');
  });
});
