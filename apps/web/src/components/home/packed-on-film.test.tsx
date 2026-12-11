import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { PackedOnFilm } from './packed-on-film';

test('promises the packing film in the wording of the shipping policy, and nothing more', () => {
  const { container } = render(<PackedOnFilm />);
  expect(screen.getByRole('heading', { name: 'We film your parcel being packed.' })).toBeInTheDocument();
  expect(container.textContent).toContain('For transparency, ARGIVA records a video of the product packaging process and shares it with the customer along with the online invoice.');
  expect(container.textContent).not.toMatch(/free|days|BIS/i);
});
