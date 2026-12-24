import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { Playground } from '../playground';
import { hasTriedProducts } from '../practice-store';
import { practiceRequests, saveOffer, savePrice, saveProducts, saveSilver, sampleProducts, type PracticeProducts } from './practice-products';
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
    expect(can()).toHaveTextContent('Cannot: Make a change that clears or removes a saved price. Only the Owner. Ask the Owner to make the change.');
    expect(can()).toHaveTextContent(/Cannot: Put a sold or withdrawn piece back/);
  });

  it('changes what is offered', async () => {
    open();
    await openProduct('Practice kada');
    await step('4 Price');
    expect(screen.getByRole('button', { name: 'Save price for PK-1-2' })).toBeInTheDocument();
    await tryAs('Manager');
    expect(screen.getByRole('button', { name: 'Send price for PK-1-2 for approval' })).toBeInTheDocument();
    await tryAs('Catalog Editor');
    expect(screen.queryByRole('button', { name: /price for/ })).not.toBeInTheDocument();
    expect(screen.getByText('You can see the prices. The Owner and Managers set them.')).toBeInTheDocument();
    await section('Size lists and tags');
    expect(screen.queryByRole('button', { name: 'Add size list' })).not.toBeInTheDocument();
  });
});

describe('what practice says', () => {
  it('says how to copy a real product', () => {
    open();
    expect(
      screen.getByText('To practise on one of your real products, open its Price step and press Try in Practice.'),
    ).toBeInTheDocument();
  });

  it('shows a count of waiting prices only to a role that can see them', async () => {
    open();
    const waiting = () => screen.getByRole('button', { name: /^Approvals/ });
    expect(waiting()).toHaveAccessibleName('Approvals (0)');
    await tryAs('Manager');
    expect(waiting()).toHaveAccessibleName('Approvals (0)');
    await openProduct('Practice kada');
    await step('4 Price');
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
    await step('4 Price');
    await type('Price of One size in rupees, before GST', '450');
    await press('Save price for One size');
    await said('Saved. The change applies now.');
    expect(product('Practice anklet').pieces.map((piece) => piece.state)).toEqual(['available', 'available']);
    await step('5 Check and publish');
    expect(screen.getByRole('heading', { name: 'Still missing before publishing' })).toBeInTheDocument();
  });

  it('marks a piece sold and puts it back, as far as the role may; changes a weight', async () => {
    open();
    await openProduct('Practice kada');
    await step('3 Sizes and pieces');
    await tryAs('Catalog Editor');
    await press('Mark PK-1-1 sold');
    await said('Saved. The piece is now: sold.');
    expect(screen.queryByRole('button', { name: 'Put PK-1-1 back' })).not.toBeInTheDocument();
    await tryAs('Manager');
    await press('Put PK-1-1 back');
    await said('Saved. The piece is now: available.');
    await press('Withdraw PK-1-2');
    await said('Saved. The piece is now: withdrawn.');
    // A new weight would clear its saved price, which only the Owner may do.
    expect(screen.queryByText('Change the weight of PK-1-1')).not.toBeInTheDocument();
    expect(screen.getByText(/saved price, so only the Owner can change its weight\. Ask the Owner/)).toBeInTheDocument();
    await tryAs('Owner');
    await userEvent.click(screen.getByText('Change the weight of PK-1-1'));
    await type('Weight of PK-1-1 (grams)', '25');
    await press('Save weight of PK-1-1');
    await said('Piece saved.');
    expect(product('Practice kada').pieces[0]).toMatchObject({ weightCentigrams: 2500, state: 'waiting_price', price: null });
  });

  it('changes a stock count and warns when it is low', async () => {
    open();
    await openProduct('Practice toe ring');
    await step('3 Sizes and pieces');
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
    await step('4 Price');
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
    await step('5 Check and publish');
    await press('Copy this product');
    expect(await screen.findByRole('heading', { level: 2, name: 'Practice kada (copy)' })).toBeInTheDocument();
    await step('5 Check and publish');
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
    await step('4 Price');
    await press('Send price for PK-1-2 for approval');
    await said(/Sent for approval/);
    await section('Approvals');
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for the Owner.')).toBeInTheDocument();
    await tryAs('Owner');
    await press(/^Approve the change/);
    await said('Approved. The change applies now.');
    expect(product('Practice kada').pieces[1]!.state).toBe('available');
  });

  it('rejects a price from the price step, after a rate change makes it out of date', async () => {
    open();
    await tryAs('Manager');
    await openProduct('Practice kada');
    await step('4 Price');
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
    await step('4 Price');
    expect(screen.getByText(/is out of date/)).toBeInTheDocument();
    await press('Reject it in Approvals');
    await press(/^Reject the change/);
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
    await step('5 Check and publish');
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

describe('practice photos and publishing', () => {
  const made: string[] = [];
  const freed: string[] = [];
  beforeEach(() => {
    made.length = 0;
    freed.length = 0;
    let count = 0;
    URL.createObjectURL = vi.fn(() => {
      count += 1;
      made.push(`blob:practice-${count}`);
      return made.at(-1)!;
    });
    URL.revokeObjectURL = vi.fn((url: string) => void freed.push(url));
  });
  afterEach(() => {
    // @ts-expect-error removed again, as jsdom has neither
    delete URL.createObjectURL;
    // @ts-expect-error removed again, as jsdom has neither
    delete URL.revokeObjectURL;
  });

  const file = (name: string, type = 'image/jpeg', size = 10) => {
    const one = new File(['x'], name, { type });
    Object.defineProperty(one, 'size', { value: size });
    return one;
  };
  const toPhotos = async (name = 'Practice kada') => {
    await openProduct(name);
    await step('2 Photos');
  };
  // The chooser's own filter is the browser's; the page checks again, so the wrong kinds are sent on purpose.
  const add = (...files: File[]) => userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText('Add photos'), files);
  const ownPhotos = () => within(screen.getByRole('region', { name: 'Product photos' }));

  it('says photos are shown from the device, never uploaded and not kept', async () => {
    open();
    await toPhotos();
    expect(screen.getByText(/shown from this device only.*never uploaded.*not kept/i)).toBeInTheDocument();
    expect(screen.queryByText(/Hidden data/)).not.toBeInTheDocument();
    expect(screen.getByText(/shown from your device, are never uploaded and are gone when you leave the page/)).toBeInTheDocument();
  });

  it('adds photos from the device, describes, moves, replaces and removes them', async () => {
    open();
    await toPhotos();
    await add(file('one.jpg'), file('two.png', 'image/png'));
    await said('Added 2 of 2 photos.');
    expect(made).toHaveLength(2);
    expect(ownPhotos().getAllByRole('img').map((img) => img.getAttribute('src'))).toEqual(made);
    expect(product('Practice kada').photos).toHaveLength(2);
    // Nothing of the pictures is stored.
    expect(window.localStorage.getItem(PRODUCTS_KEY)).not.toMatch(/blob:/);

    await userEvent.clear(screen.getByLabelText('Description of photo 1'));
    await userEvent.type(screen.getByLabelText('Description of photo 1'), 'Front view');
    await press('Save description of photo 1');
    await said('Description saved.');
    expect(product('Practice kada').photos[0]!.alt).toBe('Front view');

    await press('Move photo 1 down');
    await said(/Order saved/);
    expect(product('Practice kada').photos.map((photo) => photo.alt)).toEqual(['Practice kada', 'Front view']);

    await userEvent.upload(screen.getByLabelText('Replace photo 2'), file('three.webp', 'image/webp'));
    await said('Replaced photo 2.');
    expect(freed).toHaveLength(1);

    await press('Remove photo 1');
    await press('Yes, remove photo 1');
    await said('Photo removed.');
    expect(product('Practice kada').photos).toHaveLength(1);
    expect(freed).toHaveLength(2);
  });

  it('checks the type and size as the real screen does, and the limit of five', async () => {
    open();
    await toPhotos();
    await add(file('x.heic', 'image/heic'));
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.photo_type);
    await add(file('big.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.photo_too_large);
    expect(made).toHaveLength(0);
    await add(...[1, 2, 3, 4, 5].map((n) => file(`${n}.jpg`)));
    await said('Added 5 of 5 photos.');
    expect(screen.queryByLabelText('Add photos')).not.toBeInTheDocument();
    expect(screen.getByText(/There are 5 photos, the most allowed/)).toBeInTheDocument();
  });

  it('gives up every picture when the page is left', async () => {
    const view = open();
    await toPhotos();
    await add(file('one.jpg'));
    await said('Added 1 of 1 photo.');
    view.unmount();
    expect(freed).toEqual(made);
  });

  it('shows stored photos as not kept after the page was left and opened again', async () => {
    const first = open();
    await toPhotos();
    await add(file('one.jpg'));
    await said('Added 1 of 1 photo.');
    first.unmount();
    open();
    await toPhotos();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/Photo not kept/)).toBeInTheDocument();
    expect(screen.getByLabelText('Description of photo 1')).toBeInTheDocument();
  });

  it('lets only the Owner and Managers publish, with the checklist, and unpublish', async () => {
    open();
    await openProduct('Practice kada');
    await step('5 Check and publish');
    expect(screen.getByText(/Add at least one product photo/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    await step('2 Photos');
    await add(file('one.jpg'));
    await said('Added 1 of 1 photo.');
    await step('1 Details');
    await type('Care instructions', 'Wipe dry.');
    await press('Save details');
    await said('Details saved.');
    await step('5 Check and publish');
    await tryAs('Catalog Editor');
    expect(screen.getByText('Only the Owner or a Manager can publish or unpublish.')).toBeInTheDocument();
    await tryAs('Manager');
    await press('Publish');
    await said(/Published\. In practice nothing changes in the shop/);
    expect(product('Practice kada').state).toBe('published');

    // An editor cannot change photos of a published product, but can restock.
    await tryAs('Catalog Editor');
    await step('2 Photos');
    expect(screen.getByText('This product is published. Only the Owner and Managers can change its photos.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Add photos')).not.toBeInTheDocument();

    // The last product photo cannot go while published.
    await tryAs('Owner');
    await press('Remove photo 1');
    await press('Yes, remove photo 1');
    await said(/A published product must keep at least one product photo\. Unpublish it first/);
    await step('5 Check and publish');
    await press('Unpublish');
    await said('Unpublished. It is a draft again.');
    expect(product('Practice kada').state).toBe('draft');
  });

  it('shows the published state in the list and its filter', async () => {
    open();
    await openProduct('Practice kada');
    await step('2 Photos');
    await add(file('one.jpg'));
    await said('Added 1 of 1 photo.');
    await step('1 Details');
    await type('Care instructions', 'Wipe dry.');
    await press('Save details');
    await said('Details saved.');
    await step('5 Check and publish');
    await press('Publish');
    await said(/^Published\./);
    await press('Back to practice products');
    await choose('Show', 'published');
    expect(screen.getByRole('button', { name: 'Practice kada' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Practice toe ring' })).not.toBeInTheDocument();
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

  it('says how to change the practice rate, and starts with every price up to date', async () => {
    open();
    await section('Prices');
    expect(screen.getByRole('heading', { name: 'Practice prices' })).toBeInTheDocument();
    expect(screen.getByText(/To change the practice silver rate, choose Silver and settings/)).toBeInTheDocument();
    expect(screen.getByText('Every price is up to date.')).toBeInTheDocument();
    expect(screen.getByText('Prices you publish here apply at once.')).toBeInTheDocument();
    await tryAs('Manager');
    expect(screen.getByText(/sent to the Owner for approval\. Nothing changes until the Owner approves them/)).toBeInTheDocument();
    await tryAs('Catalog Editor');
    expect(screen.getByText(/Only the Owner and Managers publish prices/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Publish/ })).not.toBeInTheDocument();
  });

  it('changes the rate, reviews the prices left out of date and publishes them', async () => {
    open();
    await section('Silver and settings');
    await userEvent.click(screen.getByText('Change “Practice 92.5”'));
    const silver = fold('Change “Practice 92.5”');
    await userEvent.clear(silver.getByLabelText('Silver rate per gram (rupees)'));
    await userEvent.type(silver.getByLabelText('Silver rate per gram (rupees)'), '120');
    await userEvent.click(silver.getByRole('button', { name: 'Save category' }));
    await said('Saved. Saved prices do not change by themselves.');
    const before = kadaPiece(stored()).price!.finalPaise;

    await section('Prices');
    const row = within(screen.getByRole('row', { name: /Practice kada/ }));
    expect(row.getByRole('checkbox', { name: /Practice kada, Piece PK-1-1/ })).toBeChecked();
    expect(row.getByTestId('difference')).toHaveTextContent(/more/);
    await press('Publish 1 ticked price');
    expect(screen.getByRole('heading', { name: 'Check before publishing' })).toBeInTheDocument();
    await press('Publish 1 price');
    await said('Saved 1 price. They apply now.');
    expect(kadaPiece(stored()).price!.finalPaise).toBeGreaterThan(before);
    expect(screen.getByText('Every price is up to date.')).toBeInTheDocument();
  });

  it('lists a hand-set price unticked with the choice to keep it, and says what replacing it does', async () => {
    const start = sampleProducts();
    const typed = savePrice(start, 'owner', { target: { type: 'piece', id: kadaPiece(start).id }, typedPricePaise: 500000 });
    if (!typed.ok) throw new Error(typed.message);
    seed(rate(typed.state));
    open();
    await section('Prices');
    const row = within(screen.getByRole('row', { name: /Practice kada/ }));
    expect(row.getByText('Typed price')).toBeInTheDocument();
    expect(row.getByRole('checkbox', { name: /Practice kada, Piece PK-1-1/ })).not.toBeChecked();
    expect(row.getByRole('radio', { name: 'Keep my price' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
    await userEvent.click(row.getByRole('checkbox', { name: /Practice kada/ }));
    await userEvent.click(row.getByRole('radio', { name: 'Use calculated price' }));
    await press('Publish 1 ticked price');
    expect(screen.getByText(/1 typed price will be replaced by the calculated price/)).toBeInTheDocument();
    await press('Publish 1 price');
    await said('Saved 1 price. They apply now.');
    expect(kadaPiece(stored()).price!.handSet).toBe(false);
  });

  it('changes many piece-rate prices together', async () => {
    open();
    await section('Prices');
    await press('Change many');
    await press('Tick all shown');
    await type('Amount', '10');
    await choose('In', 'percent');
    const first = within(screen.getByRole('row', { name: /Size 12/ }));
    expect(first.getByTestId('new')).toHaveTextContent('₹550');
    await press('Publish 2 ticked prices');
    await press('Publish 2 prices');
    await said('Saved 2 prices. They apply now.');
    expect(stored().products.find((one) => one.name === 'Practice toe ring')!.sizes.map((one) => one.price!.finalPaise)).toEqual([55000, 55000]);
  });

  it('sends a Manager’s prices to the Owner, who approves several at once', async () => {
    open();
    await tryAs('Manager');
    await section('Prices');
    await press('Change many');
    await press('Tick all shown');
    await type('Amount', '20');
    await choose('In', 'percent');
    await press('Publish 2 ticked prices');
    await press('Send 2 prices for approval');
    await said(/^Sent 2 prices for approval\. Nothing changes until the Owner approves them\./);
    expect(stored().requests).toHaveLength(2);
    await tryAs('Owner');
    await section('Approvals');
    await press('Tick all price requests');
    await press('Approve ticked prices (2)');
    await said('Approved 2 requests.');
    expect(stored().requests).toEqual([]);
    expect(stored().products.find((one) => one.name === 'Practice toe ring')!.sizes.map((one) => one.price!.finalPaise)).toEqual([60000, 60000]);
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
    await said(/^Approved 2 requests\. 1 could not be approved and was left as it was\./);
    expect(screen.getByText('Practice kada, Piece PK-1-1:')).toBeInTheDocument();
    expect(screen.getByText(/has changed since the request, so nothing was approved/)).toBeInTheDocument();
  });

  it('sets and removes an offer on a size, with the same rules as the real screen', async () => {
    open();
    await openProduct('Practice toe ring');
    await step('4 Price');
    const card = () => within(screen.getByRole('listitem', { name: 'Size 12' }));
    await userEvent.click(card().getByText(/Add an offer/));
    await type('Offer price of Size 12 in rupees, before GST', '500');
    await press('Save offer for Size 12');
    await said(MESSAGES.offer_not_lower.replace('the normal price', 'the normal price of ₹500'));
    await type('Offer price of Size 12 in rupees, before GST', '400');
    await type('Offer on Size 12 ends on (optional)', '2020-01-01');
    await press('Save offer for Size 12');
    await said(MESSAGES.offer_ended);
    await type('Offer on Size 12 ends on (optional)', '2099-12-31');
    await press('Save offer for Size 12');
    await said('Saved. The change applies now.');
    expect(stored().offers).toMatchObject([{ type: 'size', version: 1, offer: { priceBeforeGstPaise: 40000, endsOn: '2099-12-31' } }]);
    expect(card().getByText(/Customers will see/)).toHaveTextContent('₹400');
    await userEvent.click(card().getByText(/Change the offer/));
    await press('Remove the offer on Size 12');
    // The save above and the removal each keep their own answer on screen.
    await waitFor(() => expect(screen.getAllByText('Saved. The change applies now.')).toHaveLength(2));
    expect(stored().offers).toMatchObject([{ version: 2, offer: null }]);
    expect(card().queryByText(/Customers will see/)).not.toBeInTheDocument();
  });

  it('puts a percentage off a whole product', async () => {
    open();
    await openProduct('Practice toe ring');
    await step('4 Price');
    await userEvent.click(screen.getAllByText(/Add an offer/)[0]!);
    await type(/Percentage off every size and piece of Practice toe ring/, '10');
    await press('Save offer for Practice toe ring');
    await said('Saved. The change applies now.');
    expect(screen.getAllByText(/Customers will see/)[0]).toHaveTextContent('₹450');
  });

  it('sends a Manager’s offer to the Owner, who approves it from Approvals', async () => {
    open();
    await tryAs('Manager');
    await openProduct('Practice toe ring');
    await step('4 Price');
    const card = within(screen.getByRole('listitem', { name: 'Size 12' }));
    await userEvent.click(card.getByText(/Add an offer/));
    await type('Offer price of Size 12 in rupees, before GST', '400');
    await press('Send offer for Size 12 for approval');
    await said(/^Sent for approval\./);
    expect(card.getByText(/is waiting for the Owner/)).toBeInTheDocument();
    expect(stored().offers).toEqual([]);
    await tryAs('Owner');
    await section('Approvals');
    expect(screen.getByRole('heading', { name: 'New offer: Practice toe ring, Size 12' })).toBeInTheDocument();
    await press(/^Approve/);
    await said('Approved. The change applies now.');
    expect(stored().offers).toMatchObject([{ offer: { priceBeforeGstPaise: 40000 } }]);
    expect(practiceRequests(stored())).toEqual([]);
  });

  it('shows an offer on the Approvals count, and refuses a Catalog Editor', async () => {
    const start = sampleProducts();
    const ring = start.products.find((one) => one.name === 'Practice toe ring')!;
    const outcome = saveOffer(start, 'manager', { target: { type: 'size', id: ring.sizes[0]!.id }, expectedVersion: 0, offer: { priceBeforeGstPaise: 40000, startsOn: null, endsOn: null } });
    if (!outcome.ok) throw new Error(outcome.message);
    seed(outcome.state);
    open();
    await tryAs('Catalog Editor');
    await openProduct('Practice toe ring');
    await step('4 Price');
    expect(screen.queryByText(/Add an offer/)).not.toBeInTheDocument();
    // A waiting offer is not for an Editor to see; a Manager does.
    expect(screen.queryByText(/is waiting for the Owner/)).not.toBeInTheDocument();
    await tryAs('Manager');
    expect(screen.getByText(/is waiting for the Owner/)).toBeInTheDocument();
  });

  it('reads practice saved before offers existed, and carries on when its offers are damaged', async () => {
    const old = JSON.parse(JSON.stringify(sampleProducts())) as Record<string, unknown>;
    delete old.offers;
    delete old.offerRequests;
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(old));
    open();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await openProduct('Practice toe ring');
    await step('4 Price');
    expect(screen.getAllByText(/Add an offer/).length).toBeGreaterThan(0);
    cleanup();
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify({ ...old, offers: 'broken', offerRequests: [{ no: 1 }] }));
    open();
    await section('Prices');
    expect(screen.getByText('Every price is up to date.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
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
    await openProduct('Practice toe ring');
    await step('4 Price');
    await userEvent.click(within(screen.getByRole('listitem', { name: 'Size 12' })).getByText(/Add an offer/));
    await type('Offer price of Size 12 in rupees, before GST', '400');
    await press('Save offer for Size 12');
    await said('Saved. The change applies now.');
    await press('Reset practice products');
    expect(window.localStorage.getItem(PRODUCTS_KEY)).toBeNull();
    // The check that nothing was sent is in afterEach.
  });
});
