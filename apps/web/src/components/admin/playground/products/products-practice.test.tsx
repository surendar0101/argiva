import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { Playground } from '../playground';
import { hasTriedProducts } from '../practice-store';
import { PRODUCTS_KEY, loadProducts } from './store';
import { ProductsPractice } from './products-practice';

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

const open = () => render(<ProductsPractice userId="me" role="owner" />);
const stored = () => loadProducts(window.localStorage).state;
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const tryAs = (role: 'Owner' | 'Manager' | 'Catalog Editor') =>
  userEvent.click(within(screen.getByRole('group', { name: 'Try as' })).getByRole('radio', { name: role }));
const section = (name: string) => press(new RegExp(`^${name}`));
const openProduct = (name: string) => press(name);
const step = (name: string) => press(name);
const type = async (label: string | RegExp, text: string) => {
  const box = screen.getByLabelText(label);
  await userEvent.clear(box);
  await userEvent.type(box, text);
};
const choose = (label: string | RegExp, value: string) => userEvent.selectOptions(screen.getByLabelText(label), value);
const said = async (text: string | RegExp) => expect(await screen.findByText(text)).toBeInTheDocument();
const fold = (summary: string) => within(screen.getByText(summary).closest('details')!);
const product = (name: string) => stored().products.find((one) => one.name === name)!;

describe('trying a role', () => {
  it('starts as your own role and says what each can and cannot do, with the reason', async () => {
    open();
    const can = () => screen.getByRole('region', { name: /can do$/ });
    expect(within(screen.getByRole('group', { name: 'Try as' })).getByRole('radio', { name: 'Owner' })).toBeChecked();
    expect(can()).toHaveTextContent(/Can: Approve or reject a waiting price/);
    await tryAs('Manager');
    expect(can()).toHaveTextContent(/Cannot: Approve or reject a waiting price.*Only the Owner/);
    expect(can()).toHaveTextContent(/Change the silver rate.*Owner/);
    await tryAs('Catalog Editor');
    expect(can()).toHaveTextContent(/Cannot: Set prices and charges.*Owner and Managers/);
    expect(can()).toHaveTextContent(/Cannot: Put a sold or withdrawn piece back/);
  });

  it('changes what is offered', async () => {
    open();
    await openProduct('Practice kada');
    await step('3 Price');
    expect(screen.getByRole('button', { name: 'Save price for PK-1-2' })).toBeInTheDocument();
    await tryAs('Manager');
    expect(screen.getByRole('button', { name: 'Send price for PK-1-2 for approval' })).toBeInTheDocument();
    await tryAs('Catalog Editor');
    expect(screen.queryByRole('button', { name: /price for/ })).not.toBeInTheDocument();
    expect(screen.getByText('You can see the prices. The Owner and Managers set them.')).toBeInTheDocument();
    await section('Lists');
    expect(screen.queryByRole('button', { name: 'Add size list' })).not.toBeInTheDocument();
  });
});

describe('what practice says', () => {
  it('says how to copy a real product', () => {
    open();
    expect(
      screen.getByText('To practise on one of your real products, open its Price step and press Try in playground.'),
    ).toBeInTheDocument();
  });

  it('shows a count of waiting prices only to a role that can see them', async () => {
    open();
    const waiting = () => screen.getByRole('button', { name: /^Approvals/ });
    expect(waiting()).toHaveAccessibleName('Approvals (0)');
    await tryAs('Manager');
    expect(waiting()).toHaveAccessibleName('Approvals (0)');
    await openProduct('Practice kada');
    await step('3 Price');
    await press('Send price for PK-1-2 for approval');
    await said(/Sent for approval/);
    expect(waiting()).toHaveAccessibleName('Approvals (1)');
    await tryAs('Catalog Editor');
    expect(waiting()).toHaveAccessibleName('Approvals');
  });
});

describe('every practice action is on screen', () => {
  it('makes a size list, an occasion, a style and the low-stock limit', async () => {
    open();
    await section('Lists');
    const fresh = within(screen.getByRole('heading', { name: 'New size list' }).closest('li')!);
    await userEvent.type(fresh.getByLabelText('Name of the list'), 'Bangle sizes');
    await userEvent.click(fresh.getByRole('button', { name: 'Add a size' }));
    await userEvent.type(fresh.getByLabelText('Size 1'), '2.4');
    await userEvent.click(fresh.getByRole('button', { name: 'Add size list' }));
    // Each answer takes focus when it arrives, so the next box is typed in only after it.
    await said('Size list saved.');
    await userEvent.type(screen.getByLabelText('New occasion'), 'Festival');
    await press('Add occasion');
    await said('Saved.');
    await userEvent.type(screen.getByLabelText('New style'), 'Minimal');
    await press('Add style');
    await waitFor(() => expect(screen.getAllByText('Saved.')).toHaveLength(2));
    await type('Overall low-stock limit', '3');
    await press('Save limit');
    await said('Low-stock limit saved.');
    expect(stored().sizeLists.map((list) => list.name)).toContain('Bangle sizes');
    expect(stored().occasions.map((one) => one.name)).toContain('Festival');
    expect(stored().styles.map((one) => one.name)).toContain('Minimal');
    expect(stored().lowStockLimit).toBe(3);
    expect(hasTriedProducts(window.localStorage, 'me')).toBe(true);
  });

  it('creates a product with a suggested code, ticks its sizes, adds pieces and sets a price', async () => {
    open();
    await press('New practice product');
    await type('Name', 'Practice anklet');
    await choose('Shop category', 'Practice toe rings');
    await press('Suggest a code');
    expect(screen.getByLabelText('Product code')).not.toHaveValue('');
    await type('Product code', 'ANK-1');
    await choose('How you keep count', 'piece');
    await choose('How the price is set', 'piece_rate');
    await choose('Purity', '92.5');
    await choose('Finish', 'plain');
    await press('Save and continue');

    await userEvent.click(await screen.findByRole('checkbox', { name: 'One size' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'One size' }));
    await press('Save sizes');
    await said('Sizes saved.');
    await userEvent.type(screen.getByLabelText('Weights in grams'), '2.5, 3');
    await press('Add pieces');
    await said('Added 2 pieces: ANK-1-1, ANK-1-2.');
    await step('3 Price');
    await type('Price of One size in rupees, before GST', '450');
    await press('Save price for One size');
    await said('Saved. The change applies now.');
    expect(product('Practice anklet').pieces.map((piece) => piece.state)).toEqual(['available', 'available']);
    await step('4 Check');
    expect(screen.getByRole('heading', { name: 'Still missing before publishing' })).toBeInTheDocument();
  });

  it('marks a piece sold and puts it back, as far as the role may; changes a weight', async () => {
    open();
    await openProduct('Practice kada');
    await step('2 Sizes and pieces');
    await tryAs('Catalog Editor');
    await press('Mark PK-1-1 sold');
    await said('Saved. The piece is now: sold.');
    expect(screen.queryByRole('button', { name: 'Put PK-1-1 back' })).not.toBeInTheDocument();
    await tryAs('Manager');
    await press('Put PK-1-1 back');
    await said('Saved. The piece is now: available.');
    await press('Withdraw PK-1-2');
    await said('Saved. The piece is now: withdrawn.');
    await userEvent.click(screen.getByText('Change the weight of PK-1-1'));
    await type('Weight of PK-1-1 (grams)', '25');
    await press('Save weight of PK-1-1');
    await said('Piece saved.');
    expect(product('Practice kada').pieces[0]).toMatchObject({ weightCentigrams: 2500, state: 'waiting_price', price: null });
  });

  it('changes a stock count and warns when it is low', async () => {
    open();
    await openProduct('Practice toe ring');
    await step('2 Sizes and pieces');
    await type('Quantity of Size 12', '0');
    await press('Save quantity of Size 12');
    await said('Quantity saved.');
    await press('Back to practice products');
    await choose('Show', 'low_stock');
    expect(screen.getByRole('heading', { name: 'Practice toe ring' }).closest('li')).toHaveTextContent('Size 12: 0 left');
  });

  it('changes details and charges, for the product and for one piece', async () => {
    open();
    await openProduct('Practice kada');
    await type('Description', 'Changed in practice.');
    await press('Save details');
    await said('Details saved.');
    await step('3 Price');
    await userEvent.selectOptions(screen.getAllByLabelText('For this product')[0]!, 'remove');
    await press('Save charges');
    await said('Charges saved. Saved prices do not change by themselves.');
    await userEvent.click(screen.getByText('Charges for PK-1-1 only'));
    await userEvent.selectOptions(fold('Charges for PK-1-1 only').getByLabelText('For this piece'), 'remove');
    await press('Save charges for PK-1-1');
    await said('Charges saved for this piece.');
    expect(product('Practice kada')).toMatchObject({ description: 'Changed in practice.', lineOverrides: [{ kind: 'remove', id: 'design' }] });
    expect(product('Practice kada').pieces[0]!.lineOverrides).toEqual([{ kind: 'remove', id: 'making' }]);
  });

  it('copies, archives and restores', async () => {
    open();
    await openProduct('Practice kada');
    await step('4 Check');
    await press('Copy this product');
    expect(await screen.findByRole('heading', { level: 2, name: 'Practice kada (copy)' })).toBeInTheDocument();
    await step('4 Check');
    await press('Archive');
    await said('Archived. It can be restored at any time.');
    expect(screen.getByText(/This product is archived/)).toBeInTheDocument();
    await press('Restore');
    await said('Restored as a draft.');
    expect(product('Practice kada (copy)').state).toBe('draft');
  });

  it('sends a price as Manager and approves it as Owner', async () => {
    open();
    await tryAs('Manager');
    await openProduct('Practice kada');
    await step('3 Price');
    await press('Send price for PK-1-2 for approval');
    await said(/Sent for approval/);
    await section('Approvals');
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for the Owner.')).toBeInTheDocument();
    await tryAs('Owner');
    await press(/^Approve/);
    await said('Approved. The change applies now.');
    expect(product('Practice kada').pieces[1]!.state).toBe('available');
  });

  it('rejects a price from the price step, after a rate change makes it out of date', async () => {
    open();
    await tryAs('Manager');
    await openProduct('Practice kada');
    await step('3 Price');
    await press('Send price for PK-1-2 for approval');
    await said(/Sent for approval/);
    await tryAs('Owner');
    await section('Silver and settings');
    await userEvent.click(screen.getByText('Change “Practice 92.5”'));
    const silver = fold('Change “Practice 92.5”');
    await userEvent.clear(silver.getByLabelText('Silver rate per gram (rupees)'));
    await userEvent.type(silver.getByLabelText('Silver rate per gram (rupees)'), '120');
    await userEvent.click(silver.getByRole('button', { name: 'Save category' }));
    await said('Saved. Saved prices do not change by themselves.');
    await userEvent.click(silver.getByRole('button', { name: 'Save category' }));
    await said(MESSAGES.nothing_changed);
    await section('Products');
    await openProduct('Practice kada');
    await step('3 Price');
    expect(screen.getByText(/is out of date/)).toBeInTheDocument();
    await press('Reject it in Approvals');
    await press(/^Reject/);
    await said('Rejected. Nothing changed.');
    expect(stored().requests).toEqual([]);
  });

  it('lets only the Owner change the rate and settings, and says no GST number is checked', async () => {
    open();
    await section('Silver and settings');
    expect(screen.getByText(/Practice does not ask for or check a GST number/)).toBeInTheDocument();
    await press('Save rounding and GST');
    await said(MESSAGES.nothing_changed);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Add GST (practice)' }));
    await press('Save rounding and GST');
    await said('Saved. Saved prices do not change by themselves.');
    expect(stored().gst.enabled).toBe(true);
    await tryAs('Manager');
    expect(screen.getByText(/Only the Owner changes the silver rate/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
  });

  it('adds a silver category as Owner', async () => {
    open();
    await section('Silver and settings');
    await userEvent.click(screen.getByText('Add a practice silver category'));
    const added = fold('Add a practice silver category');
    await userEvent.type(added.getByLabelText('Name'), 'Practice 80');
    await userEvent.type(added.getByLabelText('Silver rate per gram (rupees)'), '90');
    await userEvent.selectOptions(added.getByLabelText('Purity'), '80');
    await userEvent.selectOptions(added.getByLabelText('Finish'), 'plain');
    await userEvent.click(added.getByRole('button', { name: 'Save category' }));
    await said('Added “Practice 80”.');
    expect(stored().silver).toHaveLength(2);
  });

  it('reset restores the samples', async () => {
    open();
    await openProduct('Practice kada');
    await step('4 Check');
    await press('Archive');
    await said('Archived. It can be restored at any time.');
    await press('Reset practice products');
    await said('Practice products are back to the samples.');
    expect(screen.getByRole('button', { name: 'Practice kada' })).toBeInTheDocument();
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});

describe('inside the playground', () => {
  const real = { ok: true as const, categories: [] };

  it('has Prices and Products tabs, with PRACTICE marked on every view', async () => {
    render(<Playground userId="me" real={real} role="owner" />);
    const marked = () => expect(screen.getByRole('note', { name: 'Practice' })).toHaveTextContent('PRACTICE');
    const tab = (name: string) => screen.getByRole('tab', { name });
    expect(tab('Prices')).toHaveAttribute('aria-selected', 'true');
    marked();
    await userEvent.click(tab('Products'));
    expect(tab('Products')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Reset to the samples' })).not.toBeInTheDocument();
    for (const view of ['Lists', 'Silver and settings', 'Approvals', 'Products']) {
      await section(view);
      marked();
    }
    await userEvent.keyboard('{Escape}');
    tab('Products').focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Prices')).toHaveFocus();
    expect(tab('Prices')).toHaveAttribute('aria-selected', 'true');
  });

  it('can open on the Products tab', () => {
    render(<Playground userId="me" real={real} role="manager" tab="products" />);
    expect(screen.getByRole('tab', { name: 'Products' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Practice kada' })).toBeInTheDocument();
  });
});

describe('what the practice screens are built from', () => {
  const src = resolve(__dirname, '../../../..');

  /** Every file reached by imports that exist at run time. */
  function reached(entry: string): string[] {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/^(?:import|export)\s+(type\s+)?[^;]*?from\s+'(\.[^']+)'/gms)) {
        if (match[1] || match[2]!.endsWith('.css')) continue;
        const base = resolve(dirname(file), match[2]!);
        const found = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(existsSync);
        if (!found) throw new Error(`${match[2]} from ${file}`);
        visit(found);
      }
    };
    visit(entry);
    return [...seen].map((file) => relative(src, file));
  }

  it.each(['products-practice.tsx', 'try-in-playground.tsx'])('%s reaches no server code and no server action', (entry) => {
    const files = reached(join(__dirname, entry));
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((file) => file.startsWith('server/') || file.startsWith('app/'))).toEqual([]);
  });
});
