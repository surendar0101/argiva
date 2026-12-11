import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { GiftFinder } from './gift-finder';

afterEach(cleanup);

test('is a plain GET form to the shop with for, occasion and max', () => {
  const { container } = render(<GiftFinder shelves={[1000, 2000]} occasions={['Birthday', 'Wedding']} />);
  const form = container.querySelector('form')!;
  expect(form).toHaveAttribute('method', 'get');
  expect(form).toHaveAttribute('action', '/shop');
  expect(screen.getByRole('heading', { name: 'A little silver. A lot of meaning.' })).toBeInTheDocument();
  const who = screen.getByRole('group', { name: 'Who is it for?' });
  expect(within(who).getAllByRole('radio').map((radio) => [radio.getAttribute('name'), radio.getAttribute('value')])).toEqual([
    ['for', 'mother'],
    ['for', 'sister'],
    ['for', 'friend'],
    ['for', 'myself'],
  ]);
  const occasion = screen.getByRole('group', { name: 'What is the occasion?' });
  expect(within(occasion).getAllByRole('radio').map((radio) => [radio.getAttribute('name'), radio.getAttribute('value')])).toEqual([
    ['occasion', 'Birthday'],
    ['occasion', 'Wedding'],
  ]);
  const spend = screen.getByRole('group', { name: 'How much would you like to spend?' });
  expect(within(spend).getByRole('radio', { name: 'Under ₹2,000' })).toHaveAttribute('value', '2000');
  expect(within(spend).getByRole('radio', { name: 'Under ₹2,000' })).toHaveAttribute('name', 'max');
  expect(screen.getByRole('button', { name: 'Show gifts' })).toHaveAttribute('type', 'submit');
});

test('asks no occasion question when none is in use, and no spend question when there are no shelves', () => {
  render(<GiftFinder shelves={[]} occasions={[]} />);
  expect(screen.queryByRole('group', { name: 'What is the occasion?' })).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'How much would you like to spend?' })).not.toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Who is it for?' })).toBeInTheDocument();
});
