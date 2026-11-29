import { encode } from 'uqr';

/** A QR code as one SVG path on a square grid of `size` units, drawn on this server. */
export interface QrDrawing {
  size: number;
  path: string;
}

/** Draws `text` locally (it holds the authenticator secret, so it never leaves the app). */
export function drawQr(text: string): QrDrawing {
  // A border of four empty squares is what QR readers expect around the code.
  const { size, data } = encode(text, { ecc: 'M', border: 4 });
  let path = '';
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    });
  });
  return { size, path };
}
