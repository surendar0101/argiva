import { describe, expect, it } from 'vitest';
import { EDGE_HEADER, edgeGateRefuses } from './edge-gate';

const secret = 'edge-secret-for-tests-only-0123456789';

describe('edgeGateRefuses', () => {
  it('names the header', () => {
    expect(EDGE_HEADER).toBe('x-argiva-edge');
  });

  it('never refuses when no secret is set', () => {
    for (const pathname of ['/', '/admin', '/api/health', '/cart']) {
      for (const header of [null, '', 'anything']) {
        expect(edgeGateRefuses({ pathname, header, secret: undefined })).toBe(false);
      }
    }
  });

  it('lets a request with the right header through', () => {
    expect(edgeGateRefuses({ pathname: '/cart', header: secret, secret })).toBe(false);
  });

  it.each([
    ['missing', null],
    ['empty', ''],
    ['wrong', 'x'.repeat(secret.length)],
    ['longer', `${secret}x`],
    ['shorter', secret.slice(0, -1)],
  ])('refuses a %s header', (_name, header) => {
    expect(edgeGateRefuses({ pathname: '/cart', header, secret })).toBe(true);
  });

  it('leaves the two health routes open without the header', () => {
    expect(edgeGateRefuses({ pathname: '/api/health', header: null, secret })).toBe(false);
    expect(edgeGateRefuses({ pathname: '/api/ready', header: null, secret })).toBe(false);
  });

  it('refuses look-alike paths', () => {
    expect(edgeGateRefuses({ pathname: '/api/health/x', header: null, secret })).toBe(true);
    expect(edgeGateRefuses({ pathname: '/api/readyz', header: null, secret })).toBe(true);
  });

  it('does not throw for a header of a different length', () => {
    expect(() => edgeGateRefuses({ pathname: '/', header: 'a', secret })).not.toThrow();
    expect(() => edgeGateRefuses({ pathname: '/', header: 'a'.repeat(5000), secret })).not.toThrow();
  });
});
