import { within, act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signOutAction } from '../../../app/admin/actions';
import { SignOutButton } from '../sign-out-button';
import { CLEARED_KEY, clearPractice } from './clear-practice';
import { Playground } from './playground';
import { markTried, markTriedProducts, PRACTICE_KEY } from './practice-store';
import { sampleProducts } from './products/samples';
import { PRODUCTS_KEY } from './products/store';
import { TryInPlayground } from './products/try-in-playground';
import { practiceChoices, practiceView } from './products/views';

// The real screens ask for the router; practice gives them its own way around.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

vi.mock('../../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

const keep = () => {
  window.localStorage.setItem(PRACTICE_KEY, 'prices');
  window.localStorage.setItem(PRODUCTS_KEY, 'products');
  markTried(window.localStorage, 'me');
  markTriedProducts(window.localStorage, 'me');
};
const kept = () => [PRACTICE_KEY, PRODUCTS_KEY].map((key) => window.localStorage.getItem(key));
const tried = () =>
  ['argiva.practice.tried.me', 'argiva.practice.products.tried.me'].map((key) => window.localStorage.getItem(key));

/** What another tab sees when this device's practice is cleared there. */
const clearedElsewhere = () =>
  act(() => {
    clearPractice(window.localStorage);
    window.dispatchEvent(new StorageEvent('storage', { key: CLEARED_KEY }));
  });

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.mocked(signOutAction).mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('clearing practice', () => {
  it('removes both kinds of practice and keeps the "tried" notes', () => {
    keep();
    clearPractice(window.localStorage);
    expect(kept()).toEqual([null, null]);
    expect(tried()).toEqual(['yes', 'yes']);
  });

  it('leaves a different mark every time, so open tabs can tell', () => {
    clearPractice(window.localStorage);
    const first = window.localStorage.getItem(CLEARED_KEY);
    clearPractice(window.localStorage);
    expect(first).toBeTruthy();
    expect(window.localStorage.getItem(CLEARED_KEY)).not.toBe(first);
  });

  it('never throws, and removes what it can', () => {
    const removed: string[] = [];
    const refuse = () => {
      throw new Error('refused');
    };
    expect(() => clearPractice(null)).not.toThrow();
    expect(() =>
      clearPractice({
        getItem: refuse,
        setItem: refuse,
        removeItem: (key) => {
          if (key === PRACTICE_KEY) refuse();
          removed.push(key);
        },
      }),
    ).not.toThrow();
    expect(removed).toEqual([PRODUCTS_KEY]);
  });
});

describe('the sign-out button', () => {
  const press = () => userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

  it('clears practice and signs out', async () => {
    keep();
    render(<SignOutButton />);
    expect(kept()).toEqual(['prices', 'products']);
    await press();
    expect(kept()).toEqual([null, null]);
    expect(tried()).toEqual(['yes', 'yes']);
    await waitFor(() => expect(signOutAction).toHaveBeenCalledTimes(1));
  });

  it('signs out even when storage throws', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    render(<SignOutButton />);
    await press();
    await waitFor(() => expect(signOutAction).toHaveBeenCalledTimes(1));
  });
});

describe('a tab left open when practice is cleared elsewhere', () => {
  const real = { ok: true as const, categories: [] };

  it('drops the playground, says why and cannot write practice back', () => {
    render(<Playground userId="me" role="owner" real={real} />);
    const rate = screen.getAllByLabelText('Silver rate per gram (rupees)')[0]!;
    fireEvent.change(rate, { target: { value: '110' } });
    expect(window.localStorage.getItem(PRACTICE_KEY)).not.toBeNull();

    clearedElsewhere();

    expect(screen.getByRole('alert')).toHaveTextContent(/practice on this device was cleared/i);
    expect(screen.getByRole('button', { name: 'Reload this page' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Silver rate per gram (rupees)')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(PRACTICE_KEY)).toBeNull();
  });

  it('notices on coming back, when the browser did not tell it at the time', () => {
    render(<Playground userId="me" role="owner" real={real} />);
    clearPractice(window.localStorage);
    act(() => void window.dispatchEvent(new Event('pageshow')));
    expect(screen.getByRole('alert')).toHaveTextContent(/practice on this device was cleared/i);
  });

  it('is not troubled by an earlier clearing or another tab’s practice', () => {
    clearPractice(window.localStorage);
    render(<Playground userId="me" role="owner" real={real} />);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: PRACTICE_KEY })));
    expect(screen.queryByText(/was cleared/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('does not copy a real product after sign-out, even before being told', async () => {
    const state = sampleProducts();
    render(<TryInPlayground role="owner" product={practiceView(state, state.products[1]!.id)!} choices={practiceChoices(state)} />);
    clearPractice(window.localStorage);
    await userEvent.click(screen.getByRole('button', { name: 'Try in Practice' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Reload this page/);
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});

describe('the baseline of a tab', () => {
  const real = { ok: true as const, categories: [] };

  it('is kept for the whole page, so a screen that is left and opened again still knows', async () => {
    const first = render(<Playground userId="me" role="owner" real={real} />);
    first.unmount();
    clearPractice(window.localStorage);
    render(<Playground userId="me" role="owner" real={real} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/practice on this device was cleared/i);
  });
});

describe('signing out and in again in the same page', () => {
  const real = { ok: true as const, categories: [] };

  it('starts afresh, because this page did the clearing', async () => {
    const first = render(<Playground userId="me" role="owner" real={real} />);
    first.unmount();
    const out = render(<SignOutButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    out.unmount();
    render(<Playground userId="me" role="owner" real={real} />);
    expect(screen.queryByText(/was cleared/i)).not.toBeInTheDocument();
    const rate = screen.getAllByLabelText('Silver rate per gram (rupees)')[0]!;
    fireEvent.change(rate, { target: { value: '130' } });
    expect(window.localStorage.getItem(PRACTICE_KEY)).not.toBeNull();
  });
});

describe('writing practice after sign-out elsewhere, before the browser tells the page', () => {
  const real = { ok: true as const, categories: [] };

  it('does not write practice prices back', () => {
    render(<Playground userId="me" role="owner" real={real} />);
    const rate = screen.getAllByLabelText('Silver rate per gram (rupees)')[0]!;
    fireEvent.change(rate, { target: { value: '110' } });
    clearPractice(window.localStorage);
    // No storage event: the change is made first.
    fireEvent.change(rate, { target: { value: '120' } });
    expect(window.localStorage.getItem(PRACTICE_KEY)).toBeNull();
  });

  it('does not write practice products back', async () => {
    render(<Playground userId="me" role="owner" real={real} tab="products" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reset practice products' }));
    clearPractice(window.localStorage);
    await userEvent.click(screen.getByRole('link', { name: 'Practice toe ring' }));
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'More actions' })).getByRole('button', { name: 'Archive' }));
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});
