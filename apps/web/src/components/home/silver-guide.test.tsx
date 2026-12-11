import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test } from 'vitest';
import { SilverGuide } from './silver-guide';

afterEach(cleanup);

describe('SilverGuide', () => {
  test('starts at 92.5 and says the split in words', () => {
    render(<SilverGuide />);
    expect(screen.getByRole('heading', { name: 'What’s in your silver?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '92.5%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/^92\.5% silver and 7\.5% other metals\./)).toBeInTheDocument();
  });

  test.each([
    ['80%', '80% silver and 20% other metals.'],
    ['60%', '60% silver and 40% other metals.'],
  ])('%s says its split and the meter follows', async (name, words) => {
    const user = userEvent.setup();
    const { container } = render(<SilverGuide />);
    await user.click(screen.getByRole('button', { name }));
    expect(screen.getByText(new RegExp(`^${words.replace('.', '\\.')}`))).toBeInTheDocument();
    expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '92.5%' })).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('[data-meter]')).toHaveStyle({ width: `${parseFloat(name)}%` });
  });

  test('never calls the lower grades sterling', async () => {
    const user = userEvent.setup();
    const { container } = render(<SilverGuide />);
    await user.click(screen.getByRole('button', { name: '60%' }));
    expect(container.textContent).not.toMatch(/sterling|925/i);
  });
});
