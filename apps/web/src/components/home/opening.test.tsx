import { ThemeProvider } from '@argiva/ui';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { Opening, type OpeningCollection } from './opening';

afterEach(cleanup);

const piece = (name: string, sample = true) => ({ kind: 'piece' as const, src: `/images/shop/${name}.webp`, alt: `A silver ${name}`, width: 900, height: 700, sample });
const collections: OpeningCollection[] = [
  { slug: 'anklets', name: 'Anklets', picture: piece('anklet') },
  { slug: 'rings', name: 'Rings', picture: piece('ring') },
  { slug: 'earrings', name: 'Earrings', picture: { kind: 'photo', src: '/photos/e/1200.webp', alt: 'Earrings on cloth', width: 1200, height: 1500, sample: false } },
  { slug: 'silver-gifting', name: 'Gifting', picture: null },
];
const show = (items = collections, look: 'chandni' | 'warm-craft' = 'chandni', extra?: ReactNode) =>
  render(
    <ThemeProvider themeId={look}>
      <Opening headline="Generations of Silver. A New Story to Wear." collections={items} />
      {extra}
    </ThemeProvider>,
  );

describe('Opening', () => {
  test('says the headline once, opens on the first collection and offers its shop', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Generations of Silver. A New Story to Wear.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop anklets' })).toHaveAttribute('href', '/collections/anklets');
    expect(screen.getByRole('button', { name: 'Anklets' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Rings' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('lists the collections as buttons in the order given, in one group', () => {
    show();
    const group = screen.getByRole('group', { name: 'Collections' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Anklets', 'Rings', 'Earrings', 'Gifting']);
  });

  test('only the first picture is in the page until a collection is chosen', () => {
    const { container } = show();
    const pictures = container.querySelectorAll('img');
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toHaveAttribute('fetchpriority', 'high');
    expect(pictures[0]).not.toHaveAttribute('loading', 'lazy');
  });

  test('choosing Rings changes the picture, the pressed button and the shop link, which is announced politely', async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(screen.getByRole('button', { name: 'Rings' }));
    expect(screen.getByRole('button', { name: 'Rings' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Anklets' })).toHaveAttribute('aria-pressed', 'false');
    const link = screen.getByRole('link', { name: 'Shop rings' });
    expect(link).toHaveAttribute('href', '/collections/rings');
    expect(link.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    fireEvent.load(container.querySelector('img[src="/images/shop/ring.webp"]')!);
    const shown = container.querySelector('img[data-on]');
    expect(shown).toHaveAttribute('src', '/images/shop/ring.webp');
    expect(container.querySelectorAll('img[data-on]')).toHaveLength(1);
  });

  test('keeps the previous picture on show until a tapped picture has loaded', async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(screen.getByRole('button', { name: 'Rings' }));
    expect(screen.getByRole('button', { name: 'Rings' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('img[data-on]')).toHaveAttribute('src', '/images/shop/anklet.webp');
    fireEvent.load(container.querySelector('img[src="/images/shop/ring.webp"]')!);
    expect(container.querySelector('img[data-on]')).toHaveAttribute('src', '/images/shop/ring.webp');
    expect(container.querySelectorAll('img[data-on]')).toHaveLength(1);
  });

  test('the other pictures are asked for at low priority once the browser is idle', async () => {
    const { container } = show();
    await waitFor(() => expect(container.querySelectorAll('img').length).toBeGreaterThan(1));
    const others = [...container.querySelectorAll('img')].filter((one) => one.getAttribute('src') !== '/images/shop/anklet.webp');
    expect(others.length).toBeGreaterThan(0);
    for (const picture of others) expect(picture).toHaveAttribute('fetchpriority', 'low');
  });

  test('a collection with neither picture nor photo shows its name and no broken picture', async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(screen.getByRole('button', { name: 'Gifting' }));
    expect(container.querySelector('img[data-on]')).toBeNull();
    expect(container.querySelector('[data-empty-name]')).toHaveTextContent('Gifting');
    expect(screen.getByRole('link', { name: 'Shop gifting' })).toHaveAttribute('href', '/collections/silver-gifting');
  });

  test('a photo opens inside the moon', async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(screen.getByRole('button', { name: 'Earrings' }));
    fireEvent.load(container.querySelector('img[src="/photos/e/1200.webp"]')!);
    const photo = container.querySelector('img[data-on]')!;
    expect(photo.closest('[data-moon]')).not.toBeNull();
    expect(photo).toHaveAttribute('alt', 'Earrings on cloth');
  });

  test('says "Sample" on a sample opening, and not on a real one', async () => {
    const user = userEvent.setup();
    const { container } = show();
    expect(screen.getByText('Sample')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Earrings' }));
    fireEvent.load(container.querySelector('img[src="/photos/e/1200.webp"]')!);
    expect(screen.queryByText('Sample')).not.toBeInTheDocument();
  });

  test('has a moon in the orb look and none in the plain look, which still has its picture and buttons', () => {
    const orb = show();
    expect(orb.container.querySelector('[data-moon]')).not.toBeNull();
    cleanup();
    const plain = show(collections, 'warm-craft');
    expect(plain.container.querySelector('[data-moon]')).toBeNull();
    expect(plain.container.querySelector('img[data-on]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Shop anklets' })).toBeInTheDocument();
  });

  test('with no collections offers all of them and shows no row', () => {
    show([]);
    expect(screen.getByRole('link', { name: 'Explore collections' })).toHaveAttribute('href', '/collections');
    expect(screen.queryByRole('group', { name: 'Collections' })).not.toBeInTheDocument();
  });

  test('marks the chosen collection by more than colour', () => {
    const css = readFileSync(join(__dirname, 'opening.module.css'), 'utf8');
    expect(css).toMatch(/\[aria-pressed='true'\][^{]*::before/);
  });

  test('stills the sway and the change under reduced motion, and colours only through tokens', () => {
    const css = readFileSync(join(__dirname, 'opening.module.css'), 'utf8');
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/);
  });
});
