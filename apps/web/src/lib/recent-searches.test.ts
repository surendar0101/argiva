import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { forgetSearches, looksPersonal, readRecentSearches, rememberSearch, RECENT_KEY } from './recent-searches';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('recent searches', () => {
  test('remembers newest first, once each, ignoring case and extra spaces', () => {
    rememberSearch('anklets');
    rememberSearch('rings');
    rememberSearch('  Anklets ');
    expect(readRecentSearches()).toEqual(['Anklets', 'rings']);
  });

  test('keeps only the latest eight', () => {
    for (let n = 1; n <= 10; n += 1) rememberSearch(`word ${n}`);
    expect(readRecentSearches()).toHaveLength(8);
    expect(readRecentSearches()[0]).toBe('word 10');
  });

  test('forgets everything', () => {
    rememberSearch('rings');
    forgetSearches();
    expect(readRecentSearches()).toEqual([]);
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  test.each([['9876543210'], ['+91 98765 43210'], ['098-765-4321'], ['call 98765 43210'], ['a@b.co'], ['someone@example.com'], ['x@'], ['@x']])(
    'never remembers %j, which looks like a phone number or email',
    (text) => {
      expect(looksPersonal(text)).toBe(true);
      rememberSearch(text);
      expect(readRecentSearches()).toEqual([]);
    },
  );

  test.each([['anklets'], ['ring size 7'], ['92.5 silver'], ['TEST-FIXED-CHAIN'], ['ar-1234']])('remembers %j, which is an ordinary search', (text) => {
    expect(looksPersonal(text)).toBe(false);
    rememberSearch(text);
    expect(readRecentSearches()).toEqual([text]);
  });

  test('ignores a search too short or too long', () => {
    rememberSearch('a');
    rememberSearch('   ');
    rememberSearch('x'.repeat(61));
    expect(readRecentSearches()).toEqual([]);
  });

  test('a corrupt store reads as empty and is replaced by the next search', () => {
    localStorage.setItem(RECENT_KEY, '{not json');
    expect(readRecentSearches()).toEqual([]);
    rememberSearch('rings');
    expect(readRecentSearches()).toEqual(['rings']);
  });

  test('a store with the wrong shape or odd entries keeps only the good strings', () => {
    localStorage.setItem(RECENT_KEY, '{"a":1}');
    expect(readRecentSearches()).toEqual([]);
    localStorage.setItem(RECENT_KEY, JSON.stringify(['rings', 4, null, '', 'rings', '9876543210', 'a@b.co']));
    expect(readRecentSearches()).toEqual(['rings']);
  });

  test('a blocked store never throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(readRecentSearches()).toEqual([]);
    expect(() => rememberSearch('rings')).not.toThrow();
    expect(() => forgetSearches()).not.toThrow();
  });

  test('no storage at all (the property itself throws) never throws', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(readRecentSearches()).toEqual([]);
    expect(() => rememberSearch('rings')).not.toThrow();
    expect(() => forgetSearches()).not.toThrow();
  });
});
