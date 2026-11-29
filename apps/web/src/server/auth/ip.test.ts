// @vitest-environment node
// Checks the installed Better Auth's client-address resolution with our settings.
// Addresses are from the documentation ranges (RFC 5737 / RFC 3849).
import { getIP } from 'better-auth/api';
import { describe, expect, it } from 'vitest';
import { ipAddressOptions } from './auth';

const resolve = (forwardedFor: string, ranges: string[]) =>
  getIP(new Headers({ 'x-forwarded-for': forwardedFor }), { advanced: { ipAddress: ipAddressOptions(ranges) } });

describe('client address for rate limits', () => {
  it('direct Cloud Run: a forged entry on the left is ignored; the address Google appended wins', () => {
    expect(resolve('198.51.100.7, 192.0.2.10', [])).toBe('192.0.2.10');
  });

  it('a single entry is the client', () => {
    expect(resolve('192.0.2.10', [])).toBe('192.0.2.10');
  });

  it('behind a configured edge: the edge is skipped and the client found', () => {
    expect(resolve('198.51.100.7, 192.0.2.10, 203.0.113.5', ['203.0.113.0/24'])).toBe('192.0.2.10');
  });

  it('works with IPv6 edges too', () => {
    expect(resolve('198.51.100.7, 192.0.2.10, 2001:db8::5', ['2001:db8::/32'])).toBe('192.0.2.10');
  });

  it('without the edge configured, the edge itself is taken as the client (so configure it)', () => {
    expect(resolve('198.51.100.7, 192.0.2.10, 203.0.113.5', [])).toBe('203.0.113.5');
  });

  it("the library's own default (no list) gives up on several entries, which would put everyone in one bucket", () => {
    // In tests the library then falls back to 127.0.0.1; in production it uses one shared key.
    const headers = new Headers({ 'x-forwarded-for': '198.51.100.7, 192.0.2.10' });
    expect(getIP(headers, { advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } } })).toBe('127.0.0.1');
  });
});
