import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ShopQuery } from '../../lib/shop-view';
import { FilterSheet, type SheetChoices } from './filter-sheet';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

const base: ShopQuery = { inStock: false, sort: 'new', show: 24 };
const choices: SheetChoices = {
  silver: ['92.5', '80'],
  finish: ['plain', 'oxidised'],
  occasions: ['Birthday', 'Wedding'],
  collections: [
    { slug: 'rings', name: 'Rings' },
    { slug: 'anklets', name: 'Anklets' },
  ],
  minRupees: 800,
  maxRupees: 4200,
  anySoldOut: true,
};

function setup(over: { choices?: Partial<SheetChoices>; query?: Partial<ShopQuery>; showCollections?: boolean } = {}) {
  render(
    <FilterSheet
      action="/shop"
      query={{ ...base, ...over.query }}
      choices={{ ...choices, ...over.choices }}
      showCollections={over.showCollections ?? true}
    />,
  );
  return userEvent.setup();
}
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Filter and sort' }));
  return screen.getByRole('dialog', { name: 'Filter and sort' });
};

describe('FilterSheet', () => {
  test('is a dialog holding a plain GET form to the page', async () => {
    const sheet = await open(setup());
    const form = sheet.querySelector('form')!;
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/shop');
  });

  test('offers sort in the owner\'s words, and only the choices the products have', async () => {
    const sheet = await open(setup());
    for (const name of ['New first', 'Price, low to high', 'Price, high to low']) expect(within(sheet).getByRole('radio', { name })).toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: '92.5%' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('radio', { name: '60%' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('radio', { name: 'Rose Gold' })).not.toBeInTheDocument();
    expect(within(sheet).getByRole('combobox', { name: 'Occasion' })).toBeInTheDocument();
    expect(within(sheet).getByRole('spinbutton', { name: /Lowest price/ })).toHaveAttribute('step', '1');
    expect(within(sheet).getByRole('checkbox', { name: 'In stock only' })).toBeInTheDocument();
  });

  test('leaves out a choice the list does not vary in, and in-stock when nothing is sold out', async () => {
    const sheet = await open(setup({ choices: { silver: ['92.5'], finish: ['plain'], occasions: [], collections: [{ slug: 'rings', name: 'Rings' }], minRupees: 1000, maxRupees: 1000, anySoldOut: false } }));
    expect(within(sheet).queryByRole('group', { name: 'Silver' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('group', { name: 'Finish' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('combobox', { name: 'Occasion' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('combobox', { name: 'Collection' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  test('a filter in force is still offered, so it can be taken off, even when nothing has it', async () => {
    const sheet = await open(setup({ choices: { silver: [], finish: [], occasions: [], collections: [], minRupees: null, maxRupees: null, anySoldOut: false }, query: { silver: '60', occasion: 'Gone', maxRupees: 1000, inStock: true } }));
    expect(within(sheet).getByRole('radio', { name: '60%' })).toBeChecked();
    expect(within(sheet).getByRole('radio', { name: 'Any' })).toBeInTheDocument();
    expect(within(sheet).getByRole('combobox', { name: 'Occasion' })).toHaveValue('Gone');
    expect(within(sheet).getByRole('spinbutton', { name: /Highest price/ })).toHaveValue(1000);
    expect(within(sheet).getByRole('checkbox', { name: 'In stock only' })).toBeChecked();
  });

  test('the collection choice shows on the shop page and not on a collection page', async () => {
    const shop = await open(setup());
    expect(within(shop).getByRole('combobox', { name: 'Collection' })).toBeInTheDocument();
    cleanup();
    const collection = await open(setup({ showCollections: false }));
    expect(within(collection).queryByRole('combobox', { name: 'Collection' })).not.toBeInTheDocument();
  });

  test('keeps who the gift is for as a hidden field', async () => {
    const sheet = await open(setup({ query: { giftFor: 'mother' } }));
    expect(sheet.querySelector('input[type="hidden"][name="for"]')).toHaveValue('mother');
  });

  test('applying goes to the address without paging, using the router and not scrolling', async () => {
    const user = setup({ query: { show: 48, silver: '80' } });
    const sheet = await open(user);
    await user.click(within(sheet).getByRole('radio', { name: 'Price, low to high' }));
    await user.type(within(sheet).getByRole('spinbutton', { name: /Highest price/ }), '2000');
    await user.click(within(sheet).getByRole('button', { name: 'Show results' }));
    expect(push).toHaveBeenCalledWith('/shop?silver=80&max=2000&sort=price-up', { scroll: false });
  });

  test('focus goes back to the button when the sheet closes', async () => {
    const user = setup();
    const button = screen.getByRole('button', { name: 'Filter and sort' });
    const sheet = await open(user);
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(button).toHaveFocus();
  });

  test('forgets a choice once its filter is taken off, instead of showing and re-applying it', () => {
    const element = (query: Partial<ShopQuery>) => <FilterSheet action="/shop" query={{ ...base, ...query }} choices={choices} showCollections />;
    const { rerender } = render(element({ silver: '80', occasion: 'Wedding', maxRupees: 2000, inStock: true }));
    rerender(element({}));
    const sheet = document.querySelector('dialog')!;
    expect(within(within(sheet).getByRole('group', { hidden: true, name: 'Silver' })).getByRole('radio', { hidden: true, name: 'Any' })).toBeChecked();
    expect(within(sheet).getByRole('combobox', { hidden: true, name: 'Occasion' })).toHaveValue('');
    expect(within(sheet).getByRole('spinbutton', { hidden: true, name: /Highest price/ })).toHaveValue(null);
    expect(within(sheet).getByRole('checkbox', { hidden: true, name: 'In stock only' })).not.toBeChecked();
  });

  test('the button opens the dialog by itself with the browser\'s own command, and clicking still works', async () => {
    const user = setup();
    const button = screen.getByRole('button', { name: 'Filter and sort' });
    const dialog = document.querySelector('dialog')!;
    expect(dialog.id).not.toBe('');
    expect(button).toHaveAttribute('commandfor', dialog.id);
    expect(button).toHaveAttribute('command', 'show-modal');
    // The browser runs the command too: the click handler must not throw when the dialog is already open.
    await user.click(button);
    expect(dialog).toHaveAttribute('open');
    expect(() => dialog.dispatchEvent(new Event('command'))).not.toThrow();
    await user.click(button);
    expect(dialog).toHaveAttribute('open');
  });
});
