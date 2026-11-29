// @vitest-environment node
import { createOTP } from '@better-auth/utils/otp';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { drawQr } from './qr';

/** Paints the drawing's squares into pixels and reads them back with a QR reader. */
function read(drawing: { size: number; path: string }): string | undefined {
  const scale = 4;
  const side = drawing.size * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  const squares = [...drawing.path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)];
  expect(squares.map((s) => s[0]).join('')).toBe(drawing.path);
  for (const [, x, y] of squares) {
    for (let row = Number(y) * scale; row < (Number(y) + 1) * scale; row++) {
      for (let column = Number(x) * scale; column < (Number(x) + 1) * scale; column++) {
        pixels.set([0, 0, 0, 255], (row * side + column) * 4);
      }
    }
  }
  return jsQR(pixels, side, side)?.data;
}

describe('drawQr', () => {
  it('draws the sign-in library’s own authenticator address, readable by a QR reader', () => {
    const uri = createOTP('abcdefghijklmnopqrstuvwxyz123456', { digits: 6, period: 30 }).url(
      'ARGIVA Silvers',
      'a-long-staff-address@example.test',
    );
    expect(uri.startsWith('otpauth://totp/')).toBe(true);
    expect(read(drawQr(uri))).toBe(uri);
  });

  it('keeps a quiet border of four squares', () => {
    const { path } = drawQr('border');
    const xs = [...path.matchAll(/M(\d+) (\d+)/g)].flatMap(([, x, y]) => [Number(x), Number(y)]);
    expect(Math.min(...xs)).toBe(4);
  });
});
