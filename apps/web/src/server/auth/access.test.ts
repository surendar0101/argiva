// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isSignInAllowed } from './access';

describe('isSignInAllowed (the invite rule)', () => {
  it('refuses an email nobody added', () => {
    expect(isSignInAllowed(undefined, 'password', true)).toBe(false);
    expect(isSignInAllowed(undefined, 'google', true)).toBe(false);
  });

  it('refuses a deactivated person by either method', () => {
    expect(isSignInAllowed({ active: false }, 'password', true)).toBe(false);
    expect(isSignInAllowed({ active: false }, 'google', true)).toBe(false);
  });

  it('refuses Google when Google has not verified the email', () => {
    expect(isSignInAllowed({ active: true }, 'google', false)).toBe(false);
  });

  it('allows an added, active person', () => {
    expect(isSignInAllowed({ active: true }, 'google', true)).toBe(true);
    // Staff emails are entered by the Owner and never verified by email, so a password needs no verification.
    expect(isSignInAllowed({ active: true }, 'password', false)).toBe(true);
  });
});
