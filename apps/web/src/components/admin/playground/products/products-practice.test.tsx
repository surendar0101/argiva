import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as keptDatabase from '../../../../lib/kept-database';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { openPageUnsaved } from '../../../../lib/unsaved-changes';
import { Playground } from '../playground';
import { clearPractice } from '../clear-practice';
import { hasTriedProducts } from '../practice-store';
import { savePrice, saveProducts, saveSilver, sampleProducts, type PracticeProducts } from './practice-products';
import { PRODUCTS_KEY, loadProducts } from './store';
import { ProductsPractice } from './products-practice';

// The real screens ask for the router; practice gives them its own way around.
// One object, as Next's router is.
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const sent = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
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
const section = (name: string) => userEvent.click(screen.getByRole('link', { name: new RegExp(`^${name}`) }));
const type = async (label: string | RegExp, text: string) => {
  const box = screen.getByLabelText(label);
  await userEvent.clear(box);
  await userEvent.type(box, text);
};
const said = async (text: string | RegExp) => expect(await screen.findByText(text)).toBeInTheDocument();
const fold = (summary: string) => within(screen.getByText(summary).closest('details')!);
const product = (name: string) => stored().products.find((one) => one.name === name)!;

describe('trying a role', () => {
  it('uses the words of the screens in what a role can do and on Silver and settings', async () => {
    open();
    const can = screen.getByRole('region', { name: /can do$/ });
    expect(can).toHaveTextContent('The weight or charges behind a worked out price, or removing a priced size.');
    await section('Silver and settings');
    expect(screen.getByText(/These are separate from the rates on the first tab\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/calculator|by piece|by count/i);
  });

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
    expect(can()).toHaveTextContent('Cannot: Make a change that clears or removes a saved price. Only the Owner. Ask the Owner to make the change.');
    expect(can()).toHaveTextContent(/Cannot: Put a sold or withdrawn piece back/);
  });

});

describe('what practice says', () => {
  it('says how to copy a real product', () => {
    open();
    expect(
      screen.getByText('To practise on one of your real products, open it, then More details, then Offers and charges, and press Try in Practice.'),
    ).toBeInTheDocument();
  });

  it('shows a count of waiting prices only to a role that can see them, and the Owner approves', async () => {
    open();
    const waiting = () => screen.getByRole('link', { name: /^Approvals/ });
    expect(waiting()).toHaveAccessibleName('Approvals (0)');
    const state = sampleProducts();
    const kada = state.products.find((one) => one.name === 'Practice kada')!;
    const asked = savePrice(state, 'manager', { target: { type: 'piece', id: kada.pieces[1]!.id }, typedPricePaise: 60000 });
    if (!asked.ok) throw new Error(asked.message);
    cleanup();
    saveProducts(window.localStorage, asked.state);
    open();
    expect(waiting()).toHaveAccessibleName('Approvals (1)');
    await tryAs('Manager');
    await section('Approvals');
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for the Owner.')).toBeInTheDocument();
    await tryAs('Owner');
    await press(/^Approve the change/);
    await said('Practice: Approved. The change applies now.');
    expect(product('Practice kada').pieces[1]!.state).toBe('available');
    await tryAs('Catalog Editor');
    expect(waiting()).toHaveAccessibleName('Approvals');
  });
});

describe('the other practice screens', () => {
  it('makes a size list, an occasion, a style and the low-stock limit', async () => {
    open();
    await section('Size lists and tags');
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

  it('practises Ask on WhatsApp on the device only, starting at No, for the Owner only', async () => {
    open();
    await section('Silver and settings');
    expect(screen.getByRole('heading', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
    expect(screen.getByLabelText('Show it in the shop')).toHaveValue('no');
    await press('Save WhatsApp setting');
    await said(MESSAGES.nothing_changed);
    await userEvent.selectOptions(screen.getByLabelText('Show it in the shop'), 'yes');
    await press('Save WhatsApp setting');
    await said(MESSAGES.whatsapp_number_required);
    await userEvent.type(screen.getByLabelText('WhatsApp number'), '12345');
    await press('Save WhatsApp setting');
    await said(MESSAGES.invalid_whatsapp_number);
    await userEvent.clear(screen.getByLabelText('WhatsApp number'));
    await userEvent.type(screen.getByLabelText('WhatsApp number'), '98765 43210');
    await press('Save WhatsApp setting');
    await said('Saved. This is practice: the real shop is not changed.');
    expect(stored().whatsapp).toEqual({ enabled: true, number: '919876543210' });
    await tryAs('Manager');
    expect(screen.queryByLabelText('WhatsApp number')).not.toBeInTheDocument();
    // The check that nothing was sent is in afterEach.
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
    await menu('Archive');
    await said(/^Practice: Archived/);
    await follow('Products');
    await press('Reset practice products');
    await said('Practice products are back to the samples.');
    expect(screen.getByRole('link', { name: 'Practice kada' })).toBeInTheDocument();
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});

describe('inside the playground', () => {
  const real = { ok: true as const, categories: [] };

  it('has Price calculator and Products tabs, with PRACTICE marked on every view', async () => {
    render(<Playground userId="me" real={real} role="owner" />);
    const marked = () => expect(screen.getByRole('note', { name: 'Practice' })).toHaveTextContent('PRACTICE');
    const tab = (name: string) => screen.getByRole('tab', { name });
    expect(tab('Price calculator')).toHaveAttribute('aria-selected', 'true');
    marked();
    await userEvent.click(tab('Products'));
    expect(tab('Products')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Reset to the samples' })).not.toBeInTheDocument();
    for (const view of ['Size lists and tags', 'Silver and settings', 'Approvals', 'Products']) {
      await section(view);
      marked();
    }
    await userEvent.keyboard('{Escape}');
    tab('Products').focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Price calculator')).toHaveFocus();
    expect(tab('Price calculator')).toHaveAttribute('aria-selected', 'true');
  });

  it('can open on the practice Prices screen', () => {
    render(<Playground userId="me" real={real} role="owner" tab="products" view="prices" />);
    expect(screen.getByRole('heading', { name: 'Practice prices' })).toBeInTheDocument();
  });

  it('can open on the Products tab', () => {
    render(<Playground userId="me" real={real} role="manager" tab="products" />);
    expect(screen.getByRole('tab', { name: 'Products' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('link', { name: 'Practice kada' })).toBeInTheDocument();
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

describe('typing that was not saved in practice', () => {
  const typeCount = async () => {
    open();
    await openProduct('Practice toe ring');
    const box = screen.getAllByLabelText<HTMLInputElement>(/^How many of/, { selector: 'input' })[0]!;
    await userEvent.clear(box);
    await userEvent.type(box, '7');
    return box;
  };

  it.each([
    ['Reset', () => press('Reset practice products')],
    ['another role', () => tryAs('Manager')],
  ])('is asked about before %s drops it', async (_, drop) => {
    const box = await typeCount();
    await drop();
    const sheet = within(screen.getByRole('dialog', { name: '1 row not saved' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Stay' }));
    expect(box).toHaveValue('7');
    expect(screen.getByRole('radio', { name: 'Owner' })).toBeChecked();
    await drop();
    await press('Leave without saving');
    expect(screen.queryByDisplayValue('7')).toBeNull();
  });

  it('is not counted by Sign out', async () => {
    await typeCount();
    expect(openPageUnsaved()).toEqual([]);
  });

  it('Reset also removes the practice changes kept on the device', async () => {
    const removed = vi.spyOn(keptDatabase, 'removeKept');
    open();
    await press('Reset practice products');
    const matches = removed.mock.calls[0]![1];
    const row = { key: 'k', person: 'me', productId: 'p', order: 1 };
    expect([matches({ ...row, space: 'practice' }), matches({ ...row, space: 'real' })]).toEqual([true, false]);
  });
});

const link = (name: string | RegExp) => screen.getByRole('link', { name });
const follow = (name: string | RegExp) => userEvent.click(link(name));
/** A link to a product in the list, or the product page's own heading. */
const openProduct = async (name: string) => {
  if (!screen.queryByRole('link', { name })) await follow('Products');
  await follow(name);
};
/** The product page's "More actions", then one of its choices. */
const menu = async (choice: string) => {
  await press('More actions');
  await userEvent.click(within(screen.getByRole('dialog', { name: 'More actions' })).getByRole('button', { name: choice }));
};

describe('the real product screens on practice data', () => {
  const noRealLink = () => {
    for (const anchor of document.querySelectorAll('a[href]')) {
      expect(anchor.getAttribute('href')).toMatch(/^(#|\/admin\/playground|\/admin\/sign-in)/);
    }
  };

  it('shows the list with its chips and search, and opens a product with no real address anywhere', async () => {
    open();
    expect(link('Practice kada')).toHaveAttribute('href', expect.stringMatching(/^\/admin\/playground\?tab=products#\/products\//));
    noRealLink();
    await follow(/^Drafts/);
    expect(link('Practice toe ring')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox'), 'kada');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Practice toe ring' })).not.toBeInTheDocument());
    await follow('Practice kada');
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice kada' })).toBeInTheDocument();
    noRealLink();
    expect(screen.getByRole('link', { name: 'Offers and charges' })).toHaveAttribute('href', expect.stringMatching(/#\/products\/[^/]+\/price$/));
    await follow('Back to products');
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
  });

  it('copies, archives with Undo, and says "Practice:" once', async () => {
    open();
    await openProduct('Practice kada');
    await menu('Copy product');
    await press('Make a copy');
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice kada (copy)' })).toBeInTheDocument();
    await said(/^Practice: Copied as /);
    await menu('Archive');
    await said(/^Practice: Archived/);
    expect(product('Practice kada (copy)').state).toBe('archived');
    await press('Undo');
    await waitFor(() => expect(product('Practice kada (copy)').state).toBe('draft'));
    noRealLink();
  });

  it('adds a product in Quick add, and says it was saved as practice, once', async () => {
    open();
    await follow('Add product');
    const sheet = within(await screen.findByRole('dialog'));
    await userEvent.type(sheet.getByLabelText('Name'), 'Practice anklet');
    await userEvent.selectOptions(sheet.getByLabelText('Category'), 'Practice toe rings');
    await userEvent.selectOptions(sheet.getByLabelText('Silver'), '92.5|plain');
    await userEvent.click(sheet.getByRole('button', { name: 'Save as draft' }));
    const toast = await screen.findByText('Practice: Saved Practice anklet as a draft.');
    expect(toast.textContent.match(/Practice:/g)).toHaveLength(1);
    expect(await screen.findByRole('link', { name: 'Practice anklet' })).toBeInTheDocument();
    expect(product('Practice anklet').state).toBe('draft');
    noRealLink();
  });

  it('says practice has ended once it is cleared', async () => {
    open();
    await openProduct('Practice kada');
    clearPractice(window.localStorage);
    await menu('Copy product');
    await press('Make a copy');
    expect(await screen.findAllByText(/Practice has ended/)).not.toHaveLength(0);
  });
});

describe('practising prices', () => {
  const seed = (state: PracticeProducts) => saveProducts(window.localStorage, state);
  const rate = (state: PracticeProducts, ratePaisePerGram = 12000) => {
    const outcome = saveSilver(state, 'owner', { ...state.silver[0]!, ratePaisePerGram });
    if (!outcome.ok) throw new Error(outcome.message);
    return outcome.state;
  };
  const kadaPiece = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice kada')!.pieces[0]!;
  /** A Manager's price for the kada piece and one for each ring size, all waiting. */
  const asked = () => {
    const start = sampleProducts();
    const ring = start.products.find((one) => one.name === 'Practice toe ring')!;
    let state = start;
    for (const [at, typed] of [60000, 70000].entries()) {
      const outcome = savePrice(state, 'manager', { target: { type: 'size', id: ring.sizes[at]!.id }, typedPricePaise: typed });
      if (!outcome.ok) throw new Error(outcome.message);
      state = outcome.state;
    }
    return state;
  };

  const part = (name: string) =>
    userEvent.click(within(screen.getByRole('navigation', { name: 'Price screens' })).getByRole('link', { name }));
  const sheet = () => within(screen.getByRole('dialog'));
  const newRate = async (rupees: string) => {
    await type(/New rate for Practice 92\.5/, rupees);
    await press('Next: check prices');
  };

  it('shows the real Prices screen, by role', async () => {
    open();
    await section('Prices');
    expect(screen.getByRole('heading', { name: 'Practice prices' })).toBeInTheDocument();
    expect(await screen.findByLabelText(/New rate for Practice 92\.5/)).toBeInTheDocument();
    expect(screen.getByText('Prices you publish here apply at once.')).toBeInTheDocument();
    await tryAs('Manager');
    expect(screen.getByText(/sent to the Owner for approval\. Nothing changes until the Owner approves them/)).toBeInTheDocument();
    await tryAs('Catalog Editor');
    expect(screen.getByText(/Only the Owner and Managers publish prices/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Price screens' })).not.toBeInTheDocument();
  });

  it('saves a new rate as the Owner, then publishes the prices left out of date', async () => {
    open();
    await section('Prices');
    await screen.findByLabelText(/New rate for/);
    const before = kadaPiece(stored()).price!.finalPaise;
    await newRate('120');
    await said('Practice: Rate saved. No price has changed yet.');
    await press('Next: publish');
    await userEvent.click(sheet().getByRole('button', { name: 'Publish 1 price' }));
    await said('Practice: Published 1 price');
    expect(kadaPiece(stored()).price!.finalPaise).toBeGreaterThan(before);
  });

  it('sends a Manager’s rate and prices to the Owner as one batch', async () => {
    open();
    await tryAs('Manager');
    await section('Prices');
    await screen.findByLabelText(/New rate for/);
    await newRate('120');
    await userEvent.click(await screen.findByRole('button', { name: 'Next: send for approval' }));
    await userEvent.click(sheet().getByRole('button', { name: 'Send 1 for approval' }));
    await said('Practice: Sent 1 for approval');
    const { requests, rateRequests, silver } = stored();
    expect(rateRequests).toHaveLength(1);
    expect(requests.map((one) => one.batchId)).toEqual([rateRequests[0]!.batchId]);
    expect(silver[0]!.ratePaisePerGram).toBe(10000);
  });

  it('switches between the parts without leaving practice', async () => {
    open();
    await section('Prices');
    await part('Offers');
    expect(await screen.findByText('No running offers.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/prices?tab=offers');
    await userEvent.click(screen.getByRole('link', { name: 'Pick products' }));
    expect(screen.getByRole('heading', { name: 'Practice products' })).toBeInTheDocument();
  });

  it('lets the Owner approve a Manager’s batch as one, saying it was practice', async () => {
    open();
    await tryAs('Manager');
    await section('Prices');
    await screen.findByLabelText(/New rate for/);
    await newRate('120');
    await userEvent.click(await screen.findByRole('button', { name: 'Next: send for approval' }));
    await userEvent.click(sheet().getByRole('button', { name: 'Send 1 for approval' }));
    await said('Practice: Sent 1 for approval');
    await tryAs('Owner');
    await section('Approvals');
    await press('Approve it');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 1' }));
    await said('Practice: Approved 1 price.');
    expect(stored().silver[0]!.ratePaisePerGram).toBe(12000);
    expect(stored().requests).toEqual([]);
  });

  it('ticks products in the practice list and hands them to Change many under practice’s own key', async () => {
    window.sessionStorage.setItem('argiva.admin.picked.me owner', JSON.stringify(['a real one']));
    open();
    await press('Select');
    await userEvent.click(screen.getByRole('checkbox', { name: /Practice toe ring/ }));
    await press('Change prices');
    expect(await screen.findByRole('heading', { name: 'Practice prices' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/prices?tab=many');
    // The arrival is read and forgotten; what a real page left is untouched.
    expect(await screen.findByText(/^From Products: 1 product,/)).toBeInTheDocument();
    await waitFor(() => expect(window.sessionStorage.getItem('argiva.practice.picked.me owner')).toBeNull());
    expect(window.sessionStorage.getItem('argiva.admin.picked.me owner')).toBe('["a real one"]');
  });

  it('puts ticked practice products on offer', async () => {
    open();
    await press('Select');
    await userEvent.click(screen.getByRole('checkbox', { name: /Practice toe ring/ }));
    await press('Put on offer');
    // The preview is read first.
    await sheet().findByRole('list', { name: 'Preview' });
    await userEvent.click(sheet().getByRole('button', { name: 'Start offer on 1 product' }));
    await said(/^Practice: Offer saved on 1 product\./);
    expect(stored().offers).toHaveLength(1);
  });

  it('forgets ticked and typed prices with a Reset', async () => {
    window.sessionStorage.setItem('argiva.practice.picked.me owner', '["x"]');
    window.sessionStorage.setItem('argiva.practice.picked.ticks.me owner', '["x"]');
    window.sessionStorage.setItem('argiva.rate-change.practice', '{"person":"me owner"}');
    window.sessionStorage.setItem('argiva.change-many.practice', '{"person":"me owner"}');
    open();
    await press('Reset practice products');
    expect(window.sessionStorage.getItem('argiva.rate-change.practice')).toBeNull();
    expect(window.sessionStorage.getItem('argiva.change-many.practice')).toBeNull();
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith('argiva.practice.picked.'))).toEqual([]);
  });

  it('names what could not be approved, and decides the rest', async () => {
    const start = asked();
    const kadaAsk = savePrice(start, 'manager', { target: { type: 'piece', id: kadaPiece(start).id }, typedPricePaise: 450000 });
    if (!kadaAsk.ok) throw new Error(kadaAsk.message);
    // The rate then moves: the kada's request was worked out from the old one.
    seed(rate(kadaAsk.state));
    open();
    await section('Approvals');
    await press('Tick all price requests');
    await press('Approve ticked prices (3)');
    await said(/^Practice: Approved 2 requests\. 1 could not be approved and was left as it was\./);
    expect(screen.getByText('Practice kada, Piece PK-1-1:')).toBeInTheDocument();
    expect(screen.getByText(/has changed since the request, so nothing was approved/)).toBeInTheDocument();
  });

  it('reads practice saved before Ask on WhatsApp existed, starting at No', async () => {
    const old = JSON.parse(JSON.stringify(sampleProducts())) as Record<string, unknown>;
    delete old.whatsapp;
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(old));
    open();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await section('Silver and settings');
    expect(screen.getByLabelText('Show it in the shop')).toHaveValue('no');
    expect(screen.getByLabelText('WhatsApp number')).toHaveValue('');
  });

  it('is cleared with practice by Reset, and sends nothing to the server', async () => {
    open();
    await section('Size lists and tags');
    await type('Overall low-stock limit', '3');
    await press('Save limit');
    await said('Low-stock limit saved.');
    await press('Reset practice products');
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
    // The check that nothing was sent is in afterEach.
  });
});

describe('offers and charges of a practice product', () => {
  const offers = async (name: string) => {
    await openProduct(name);
    await userEvent.click(screen.getByText('More details'));
    await follow('Offers and charges');
  };

  it('has its own practice address and leads back to the product', async () => {
    open();
    await offers('Practice toe ring');
    expect(window.location.hash).toBe(`#/products/${product('Practice toe ring').id}/price`);
    expect(screen.getByRole('heading', { name: 'Offer for the whole product' })).toBeInTheDocument();
    await follow('Back to the product');
    expect(window.location.hash).toBe(`#/products/${product('Practice toe ring').id}`);
    expect(screen.getByText('More details')).toBeInTheDocument();
  });

  it('saves and removes an offer, and marks it in the list', async () => {
    open();
    await offers('Practice toe ring');
    await userEvent.type(screen.getByLabelText('Percentage off every size and piece of Practice toe ring'), '10');
    await press('Save offer for Practice toe ring');
    await said('Practice: Saved. The change applies now.');
    expect(stored().offers).toHaveLength(1);
    await follow('Products');
    expect(screen.getByRole('link', { name: 'Practice toe ring' }).closest('li, tr')).toHaveTextContent('10% off');
    await offers('Practice toe ring');
    await press(/^Remove the offer/);
    await said(/^Practice: /);
    expect(screen.queryByText(/^Practice: Practice:/)).not.toBeInTheDocument();
  });

  it('sends a Manager’s offer to the Owner, who approves it in practice', async () => {
    open();
    await tryAs('Manager');
    await offers('Practice toe ring');
    await userEvent.type(screen.getByLabelText('Percentage off every size and piece of Practice toe ring'), '10');
    await press('Send offer for Practice toe ring for approval');
    await said(/^Practice: Sent for approval\./);
    expect(stored().offers).toHaveLength(0);
    await tryAs('Owner');
    await follow(/^Approvals/);
    await press(/^Approve the change/);
    await said('Practice: Approved. The change applies now.');
    expect(stored().offers).toHaveLength(1);
  });

  it('changes charges for the product and for one piece', async () => {
    open();
    await offers('Practice kada');
    const charge = async (button: string) => {
      const form = within(screen.getByRole('button', { name: button }).closest('form')!);
      await userEvent.selectOptions(form.getAllByRole('combobox')[0]!, 'remove');
      await press(button);
    };
    // The second charge for the product, the first for the piece: a charge a piece changes cannot go.
    await userEvent.selectOptions(within(screen.getByRole('button', { name: 'Save charges' }).closest('form')!).getAllByRole('combobox')[1]!, 'remove');
    await press('Save charges');
    await said(/^Practice: /);
    expect(product('Practice kada').lineOverrides).toEqual([{ kind: 'remove', id: 'making' }]);
    await charge('Save charges for PK-1-2');
    await said('Practice: Charges saved for this piece.');
    expect(product('Practice kada').pieces[1]!.lineOverrides).toEqual([{ kind: 'remove', id: 'design' }]);
  });
});
