import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleProducts } from './samples';
import { loadProducts, PRODUCTS_KEY } from './store';
import { TryInPlayground } from './try-in-playground';
import { practiceChoices, practiceView } from './views';

const sent = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', sent);
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(sent);
});
afterEach(() => {
  cleanup();
  expect(sent).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const state = sampleProducts();
const kada = practiceView(state, state.products[1]!.id)!;
const choices = practiceChoices(state);
const press = () => userEvent.click(screen.getByRole('button', { name: 'Try in playground' }));

describe('Try in playground', () => {
  it('copies the product to this device and says what was copied and what is kept', async () => {
    render(<TryInPlayground role="owner" product={kada} choices={choices} />);
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
    await press();
    expect(screen.getByRole('status')).toHaveTextContent(
      /Copied “Practice kada”.*real saved prices and charges.*kept on this device until sign-out.*Nothing real was changed/,
    );
    expect(screen.getByText(/^Makes a copy/)).toHaveTextContent('stays on this device until you sign out');
    expect(screen.getByRole('link', { name: 'Open practice products' })).toHaveAttribute('href', '/admin/playground?tab=products');
    expect(loadProducts(window.localStorage).state.products).toHaveLength(state.products.length + 1);
  });

  it('says so when it cannot be kept', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    render(<TryInPlayground role="owner" product={kada} choices={choices} />);
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be kept');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
