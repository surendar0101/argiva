import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Family } from './family';

test('tells the family story in three lines with a way to our story', () => {
  render(<Family />);
  expect(screen.getByRole('heading', { name: 'A legacy that deserves to shine.' })).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByText(/built the foundations of our family’s silver jewellery business/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Get to know ARGIVA' })).toHaveAttribute('href', '/our-story');
});
