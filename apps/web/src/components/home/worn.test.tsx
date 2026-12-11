import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { Picture } from '../../shop-content';
import { Worn } from './worn';

afterEach(cleanup);

const picture: Picture = {
  src: '/images/shop/walk2.webp',
  alt: 'Silver anklets worn under a blue cotton saree',
  width: 1600,
  height: 1067,
  sample: true,
  credit: { text: 'Photo: Shoot stufz, Wikimedia Commons, CC BY-SA 4.0, cropped', href: 'https://commons.example/walk' },
};

test('shows the picture with its credit as a small link, and a way to the lead collection', () => {
  render(<Worn picture={picture} shop={{ href: '/collections/anklets', label: 'Shop anklets' }} />);
  expect(screen.getByRole('heading', { name: 'Some pieces become part of your everyday style.' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: picture.alt })).toHaveAttribute('loading', 'lazy');
  const credit = screen.getByRole('link', { name: picture.credit!.text });
  expect(credit).toHaveAttribute('href', picture.credit!.href);
  expect(credit).toHaveAttribute('rel', expect.stringContaining('noopener'));
  expect(screen.getByRole('link', { name: 'Shop anklets' })).toHaveAttribute('href', '/collections/anklets');
});

test('without a picture still says the line, with no broken image', () => {
  const { container } = render(<Worn picture={null} shop={{ href: '/collections', label: 'Shop collections' }} />);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Some pieces become part of your everyday style.' })).toBeInTheDocument();
});
