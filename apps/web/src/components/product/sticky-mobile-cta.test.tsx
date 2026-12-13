import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { StickyMobileCta } from './sticky-mobile-cta';

const price = { paise: 179900, wasPaise: null, from: false };

describe('StickyMobileCta', () => {
  afterEach(cleanup);

  test('a Purchase group with the price and one button', () => {
    render(<StickyMobileCta price={price} state={{ label: 'Add to bag', action: 'add' }} onPress={() => undefined} />);
    const group = screen.getByRole('group', { name: 'Purchase' });
    expect(group).toHaveTextContent('₹1,799');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('says From when sizes differ', () => {
    render(<StickyMobileCta price={{ ...price, from: true }} state={{ label: 'Choose a size', action: 'choose' }} onPress={() => undefined} />);
    expect(screen.getByRole('group', { name: 'Purchase' })).toHaveTextContent('From');
  });

  test('add and choose both press once', async () => {
    const onPress = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<StickyMobileCta price={price} state={{ label: 'Add to bag', action: 'add' }} onPress={onPress} />);
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    rerender(<StickyMobileCta price={price} state={{ label: 'Choose a size', action: 'choose' }} onPress={onPress} />);
    await user.click(screen.getByRole('button', { name: 'Choose a size' }));
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  test('none is disabled, shows its reason, and has no price when null', () => {
    const onPress = vi.fn();
    render(<StickyMobileCta price={null} state={{ label: 'Sold out', action: 'none' }} onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Sold out' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Sold out');
    expect(screen.getByRole('group', { name: 'Purchase' })).not.toHaveTextContent('₹');
  });

  test('the button is at least 44px tall and the bar keeps the focused field clear', () => {
    const css = readFileSync(join(__dirname, 'sticky-mobile-cta.module.css'), 'utf8');
    expect(css).toMatch(/min-height:\s*(44px|2\.75rem|var\(--argiva-size-tap-min\))/);
    expect(css).toMatch(/scroll-padding-bottom:\s*var\(--argiva-buy-bar-height\)/);
    expect(css).toMatch(/:global\(body\)\s*\{\s*padding-bottom:\s*var\(--argiva-buy-bar-height\)/);
    const toast = readFileSync(join(__dirname, '../shop/toast.module.css'), 'utf8');
    expect(toast).toMatch(/bottom:\s*calc\(var\(--argiva-buy-bar-height/);
    expect(toast).not.toMatch(/54rem/);
    expect(css).toMatch(/env\(safe-area-inset-bottom\)/);
  });
});
