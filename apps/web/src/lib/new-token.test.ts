import { afterEach, describe, expect, it, vi } from 'vitest';
import { newToken } from './new-token';

afterEach(() => vi.unstubAllGlobals());

const SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newToken', () => {
  it('is a new UUID each time', () => {
    expect(newToken()).toMatch(SHAPE);
    expect(newToken()).not.toBe(newToken());
  });

  it('works where randomUUID is missing, as on a plain network address', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    expect(newToken()).toMatch(SHAPE);
    expect(newToken()).not.toBe(newToken());
  });
});
