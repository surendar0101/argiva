import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { product as view, silver } from '../../../components/admin/products/fixtures';
import { LEAVING } from '../../../lib/kept-database';
import { openPageUnsaved } from '../../../lib/unsaved-changes';
import { fieldValues } from '../../../server/admin/product-fields';
import { saved } from '../saves/test-kit';
import { toPageProduct } from './page-product';
import { ProductPage } from './product-page';
import { blur, control, loaded, openMore, setup, status, type, UNLOADED, WEDDING } from './test-page';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the frame of the product page', () => {
  it('holds the sections in order, in two columns', async () => {
    const { settle, container } = setup();
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Kada' })).toBeInTheDocument();
    const columns = [...container.querySelectorAll('[data-column]')].map((column) =>
      [...column.querySelectorAll('h2')].map((heading) => heading.textContent),
    );
    expect(columns).toEqual([
      ['Photos', 'Basics'],
      ['Sizes and stock', 'Price', 'More details'],
    ]);
    const strip = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(strip).getAllByRole('link').map((link) => link.textContent?.replace('✓', ''))).toEqual([
      'Photos, not done',
      'Basics, not done',
      'Stock, done',
      'Price, not done',
      'More',
    ]);
  });

  it('shows at most 9 controls with More details closed', async () => {
    const { settle, container } = setup();
    await settle();
    const fields = [...container.querySelectorAll('input, select, textarea, [aria-pressed]')].filter(
      // The photos and the size and price tables are what the step pages were; the limit is for the fields.
      (control) => !control.closest('details, dialog, table, #section-photos, #section-price, [aria-label="Add pieces"]'),
    );
    expect(fields.length).toBeLessThanOrEqual(9);
  });

  it('links to no step page but the price one, and keeps offers and charges in reach', async () => {
    const { settle } = setup();
    await settle();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const step of ['photos', 'sizes', 'check']) expect(hrefs).not.toContain(`/admin/products/p1/${step}`);
    expect(screen.getByRole('link', { name: 'Offers and charges', hidden: true }).closest('#section-details')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Back to products' })).toHaveAttribute('href', '/admin/products');
  });

  it('says which piece was opened', async () => {
    const { settle } = setup({ piece: 'x1' });
    await settle();
    expect(screen.getByText('You opened piece K-1-1.')).toBeInTheDocument();
  });

  it('shows an Editor no price', async () => {
    const { settle } = setup({ role: 'catalog_editor' });
    await settle();
    expect(screen.getByText('Price is set by the Owner or a Manager.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Set prices' })).not.toBeInTheDocument();
  });

  it('offers only copy and restore on an archived product', async () => {
    const { settle } = setup({ over: { state: 'archived' } });
    await settle();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bring back as a draft' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = within(screen.getByRole('dialog', { name: 'More actions' }));
    expect(menu.getByRole('button', { name: 'Copy product' })).toBeInTheDocument();
    expect(menu.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
  });
});

describe('who may change Basics', () => {
  const BASICS = ['Name', 'Category', 'Code', 'Silver', 'Description', 'Care'];
  it.each([
    ['owner', 'draft', true],
    ['manager', 'draft', true],
    ['catalog_editor', 'draft', true],
    ['owner', 'published', true],
    ['manager', 'published', true],
    ['catalog_editor', 'published', false],
  ] as const)('%s on a %s product', async (role, state, editable) => {
    const { settle } = setup({ role, over: { state } });
    await settle();
    for (const label of BASICS) {
      if (editable) expect(control(label)).toBeEnabled();
      else expect(screen.queryByLabelText(label, { selector: 'input, select, textarea' })).not.toBeInTheDocument();
    }
    const lock = screen.queryAllByText('Live products are changed by the Owner or a Manager.');
    expect(lock.length > 0).toBe(!editable);
  });
});

describe('the values that are saved', () => {
  it('saves Silver as one value: the silver category', async () => {
    const { settle, server } = setup({ over: { method: 'calculator', silverCategoryId: null } });
    await settle();
    fireEvent.change(control('Silver'), { target: { value: silver.id } });
    await settle();
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]).toMatchObject({ field: 'silver', value: { silverCategoryId: silver.id } });
  });

  it('saves Silver as one value: purity and finish', async () => {
    const { settle, server } = setup({ over: { method: 'piece_rate', silverCategoryId: null, purity: '80', finish: 'plain' } });
    await settle();
    expect(screen.queryByLabelText('Purity')).not.toBeInTheDocument();
    fireEvent.change(control('Silver'), { target: { value: '92.5|oxidised' } });
    await settle();
    expect(server.requests[0]).toMatchObject({ field: 'silver', value: { purity: '92.5', finish: 'oxidised' } });
  });

  it('keeps tags that are not among the loaded choices', async () => {
    const { settle, server, answer } = setup({ over: { occasionIds: [UNLOADED] } });
    await settle();
    openMore();
    fireEvent.click(screen.getByLabelText('Wedding'));
    await settle();
    expect(server.requests[0]).toMatchObject({ field: 'occasionIds', value: [UNLOADED, WEDDING] });
    await answer();
    fireEvent.click(screen.getByLabelText('Wedding'));
    await settle();
    expect(server.requests[1]).toMatchObject({ field: 'occasionIds', value: [UNLOADED] });
  });

  it('gives the engine a value for every field', () => {
    expect(fieldValues(view)).toMatchObject({ silver: { silverCategoryId: 's1' }, code: 'K-1' });
    expect(fieldValues({ ...view, method: 'piece_rate', purity: '80', finish: 'plain' })).toMatchObject({
      silver: { purity: '80', finish: 'plain' },
    });
    expect(Object.keys(fieldValues(view))).toHaveLength(18);
  });

  it('reads weight in grams and keeps what cannot be read', async () => {
    const { settle, server } = setup();
    await settle();
    openMore();
    type('Shipping weight (grams)', '12.');
    expect(screen.getByText('Use grams, with up to two places after the dot.')).toBeInTheDocument();
    type('Shipping weight (grams)', '12.5');
    blur('Shipping weight (grams)');
    await settle();
    expect(server.requests[0]).toMatchObject({ field: 'shippingWeightCentigrams', value: 1250 });
    expect(screen.getByLabelText('Shipping weight (grams)')).toHaveValue('12.5');
  });
});

describe('the states of saving', () => {
  it('says Saving, Still saving, Saved and then the time', async () => {
    const { settle, advance, answer } = setup();
    await settle();
    expect(status()).toHaveTextContent('All changes saved');
    type('Name', 'Kada two');
    expect(status()).toHaveTextContent('Saving…');
    await advance(800 + 400);
    expect(within(screen.getByTestId('state-name')).getByText('Saving…')).toBeInTheDocument();
    await advance(8000);
    expect(within(screen.getByTestId('state-name')).getByText('Still saving…')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Still saving…');
    expect(control('Name')).toBeEnabled();
    await answer();
    expect(status()).toHaveTextContent('All changes saved');
    expect(within(screen.getByTestId('state-name')).getByText('Saved')).toBeInTheDocument();
    expect(screen.getByTestId('saved-basics')).toHaveTextContent('Saved');
    await advance(2000);
    expect(screen.getByTestId('saved-basics')).toHaveTextContent('Saved 10:42');
    expect(within(screen.getByTestId('state-name')).queryByText('Saved')).not.toBeInTheDocument();
  });

  it('keeps the text of a save that failed, and tries again', async () => {
    const { settle, advance, server } = setup();
    await settle();
    server.always(new Error('down'));
    type('Description', 'A kada.');
    blur('Description');
    await advance(20_000);
    expect(status()).toHaveTextContent('1 change not saved');
    expect(screen.getByTestId('state-description')).toHaveTextContent('Not saved. Try again');
    expect(control('Description')).toHaveValue('A kada.');
    expect(control('Description')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('save-toast')).toHaveTextContent('Could not save Description. Your text is kept. Try again');
    server.always(saved(3));
    fireEvent.click(within(screen.getByTestId('state-description')).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(status()).toHaveTextContent('All changes saved');
    expect(screen.queryByTestId('save-toast')).not.toBeInTheDocument();
  });

  it('says why a change was refused', async () => {
    const { settle, answer } = setup({ over: { state: 'published' } });
    await settle();
    type('Care', '');
    type('Care', 'x');
    blur('Care');
    await settle();
    await answer({ status: 'refused', message: 'A live product needs care instructions.' } as never);
    expect(screen.getByTestId('state-careInstructions')).toHaveTextContent('Not saved. A live product needs care instructions.');
  });

  it('keeps changes while offline', async () => {
    const { settle, online, server } = setup();
    await settle();
    act(() => online.set(false));
    type('Care', 'Wipe.');
    await settle();
    expect(status()).toHaveTextContent('You are offline. Changes are kept on this phone and saved when you are back.');
    expect(screen.getByTestId('state-careInstructions')).toHaveTextContent('Waiting to save');
    expect(server.requests).toHaveLength(0);
  });

  it('keeps the change when the sign-in ends', async () => {
    const { settle, answer } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await answer({ status: 'signed_out' } as never);
    expect(status()).toHaveTextContent('Your sign-in ended. Your 1 change is kept.');
    // In the sheet, and on the page for after the sheet is closed.
    const links = screen.getAllByRole('link', { name: 'Sign in again' });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute('target', '_blank');
    expect(control('Name')).toHaveValue('Kada two');
  });

  it.each([
    [{ mine: false, by: 'Ravi' }, 'Ravi changed this. Saved there: “Theirs”. Yours is kept here and is not saved.'],
    [{ mine: false, by: null }, 'This was changed somewhere else. Saved there: “Theirs”. Yours is kept here and is not saved.'],
    [{ mine: true, by: 'Asha' }, 'You changed this somewhere else. Saved there: “Theirs”. What is typed here is kept and is not saved.'],
  ])('shows both values of a clash (%o)', async (who, words) => {
    const { settle, answer } = setup();
    await settle();
    type('Name', 'Mine');
    blur('Name');
    await settle();
    await answer({ status: 'conflict', theirs: 'Theirs', at: null, ...who } as never);
    expect(screen.getByTestId('state-name')).toHaveTextContent(words);
    expect(control('Name')).toHaveValue('Mine');
  });

  it('hides the form when someone else signs in', async () => {
    const { settle, identity } = setup();
    await settle();
    act(() => identity.set('u2'));
    await settle();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kada' })).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('Someone else signed in on this device. Reload this page.');
  });

  it('waits to be ready before a field can be typed in', () => {
    const { identity } = setup();
    expect(identity.get()).not.toBe(LEAVING);
    expect(control('Name')).toBeDisabled();
  });
});

describe('changes by someone else', () => {
  it('has a polite live region on the page before there is anything to say', async () => {
    const { settle, answer, container } = setup();
    await settle();
    const region = container.querySelector('[data-testid="others-notes"]');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeInTheDocument();
    expect(region).toBeEmptyDOMElement();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await answer(saved(4, { others: [{ field: 'careInstructions', by: 'Ravi', at: new Date(Date.now() - 2 * 60_000).toISOString() }] }));
    expect(region).toHaveTextContent('Ravi changed Care 2 min ago.');
  });

  it('says who changed what, reloads the page, and shows the new value', async () => {
    const { settle, answer, redraw } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    const at = new Date(Date.now() - 2 * 60_000).toISOString();
    await answer(saved(4, { others: [{ field: 'careInstructions', by: 'Ravi', at }] }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Ravi changed Care 2 min ago.')).toBeInTheDocument();
    redraw({ version: 4, name: 'Kada two', careInstructions: 'By Ravi.' });
    await settle();
    expect(control('Care')).toHaveValue('By Ravi.');
    expect(screen.getByRole('button', { name: 'Show' })).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('a page the browser kept', () => {
  it('asks for a fresh copy when it is drawn again from the same read, as after Back', () => {
    const given = toPageProduct(view, 'owner');
    const values = fieldValues(view);
    const { desk } = setup();
    cleanup();
    router.refresh.mockClear();
    const first = render(<ProductPage desk={desk} product={given} values={values} choices={loaded} />);
    expect(router.refresh).not.toHaveBeenCalled();
    first.unmount();
    render(<ProductPage desk={desk} product={given} values={values} choices={loaded} />);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('another silver type chosen as a field', () => {
  it('loads the page again when charges went with it, and then no longer says the product has its own', async () => {
    const added = { kind: 'add' as const, line: { id: 'stone', name: 'Stone', basis: 'fixed' as const, value: 1, customerVisible: true } };
    const { settle, answer, redraw } = setup({ over: { state: 'draft', silverCategoryId: 's0', lineOverrides: [added] } });
    await settle();
    const hint = /removes this product’s own charges/;
    expect(screen.getByText(hint)).toBeInTheDocument();
    router.refresh.mockClear();
    type('Silver', silver.id);
    await settle();
    await answer(saved(3, { reload: true, wrote: true, stored: { silver: { silverCategoryId: silver.id } } }));
    expect(router.refresh).toHaveBeenCalled();
    redraw({ version: 3, silverCategoryId: silver.id, lineOverrides: [] });
    await settle();
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show' })).not.toBeInTheDocument();
  });
});

describe('the section strip', () => {
  it('goes to a section and focuses its title without a history step', async () => {
    const { settle, container } = setup();
    await settle();
    const strip = within(screen.getByRole('navigation', { name: 'Sections' }));
    for (const [name, title] of [['Basics, not done', 'Basics'], ['More', 'More details']] as const) {
      // False: the browser is not to follow the link.
      expect(fireEvent.click(strip.getByRole('link', { name: name.startsWith('More') ? name : /Basics/ }))).toBe(false);
      expect(screen.getByRole('heading', { name: title })).toHaveFocus();
    }
    expect(container.querySelector('#section-details details')).toHaveAttribute('open');
    expect(strip.getByRole('link', { name: 'More' })).toHaveAttribute('href', '#section-details');
  });
});

describe('a number that cannot be read', () => {
  it('counts as not saved in the status line, for leaving and for signing out', async () => {
    const { settle } = setup();
    await settle();
    openMore();
    type('Low-stock limit', '12x');
    await settle();
    expect(status()).toHaveTextContent('1 change not saved');
    expect(openPageUnsaved()).toEqual(['p1/lowStockLimit']);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    type('Low-stock limit', '');
    await settle();
    expect(status()).toHaveTextContent('All changes saved');
    expect(openPageUnsaved()).toEqual([]);
  });
});

describe('how it is counted and priced', () => {
  const draft = { state: 'draft' as const, pieces: [] };
  const each = 'Each one is different: its own weight and code';

  it('asks first, then saves with the version the page holds', async () => {
    const { settle, saveSetup } = setup({ over: { ...draft, tracking: 'count' } });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: each }));
    expect(saveSetup).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change' }));
    await settle();
    expect(saveSetup).toHaveBeenCalledWith({ id: 'p1', expectedVersion: 2, tracking: 'piece' });
  });

  it('does not act while a change is not saved', async () => {
    const { settle, saveSetup, answer } = setup({ over: { ...draft, tracking: 'count' } });
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await answer({ status: 'refused', message: 'No.' } as never);
    fireEvent.click(screen.getByRole('button', { name: each }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change' }));
    await settle();
    expect(saveSetup).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Some changes are not saved yet.');
  });

  it('asks which silver type when the price is to be worked out', async () => {
    const { settle, saveSetup } = setup({ over: { ...draft, method: 'piece_rate', silverCategoryId: null, purity: '80', finish: 'plain' } });
    await settle();
    openMore();
    fireEvent.click(screen.getByRole('button', { name: 'Work it out from the weight' }));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.change(sheet.getByLabelText('Silver type'), { target: { value: silver.id } });
    fireEvent.click(sheet.getByRole('button', { name: 'Change' }));
    await settle();
    expect(saveSetup).toHaveBeenCalledWith({ id: 'p1', expectedVersion: 2, method: 'calculator', silverCategoryId: silver.id });
  });

  it.each([
    ['signed_out', 'You are signed out, so nothing was saved. Sign in again in another tab, then save here.'],
    ['other_person', 'Someone else is signed in on this device now, so nothing was saved.'],
    ['forbidden', 'Your role does not allow this.'],
  ] as const)('keeps the sheet and the choice when the answer is %s, and says what to do', async (reason, message) => {
    const { settle, saveSetup } = setup({ over: { ...draft, method: 'piece_rate', silverCategoryId: null, purity: '80', finish: 'plain' } });
    saveSetup.mockResolvedValueOnce({ status: 'error', reason, message });
    await settle();
    openMore();
    fireEvent.click(screen.getByRole('button', { name: 'Work it out from the weight' }));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.change(sheet.getByLabelText('Silver type'), { target: { value: silver.id } });
    fireEvent.click(sheet.getByRole('button', { name: 'Change' }));
    await settle();
    expect(sheet.getByRole('alert')).toHaveTextContent(message);
    expect(sheet.getByLabelText('Silver type')).toHaveValue(silver.id);
    if (reason === 'signed_out') expect(sheet.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('target', '_blank');
    // The same choice again, once it can be taken.
    fireEvent.click(sheet.getByRole('button', { name: 'Change' }));
    await settle();
    expect(saveSetup).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    [{ state: 'published' as const }, 'Locked while the product is live.'],
    [{ state: 'draft' as const }, 'Locked once there is a piece, stock or a price.'],
  ])('says why it is locked (%o)', async (over, reason) => {
    const { settle } = setup({ over });
    await settle();
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: each })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'All the same: one price per size' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('what a role is told about a product’s own charges', () => {
  const overrides = [
    { kind: 'change' as const, id: 'design', value: 987_654 },
    { kind: 'add' as const, line: { id: 'extra', name: 'Stone setting', basis: 'fixed' as const, value: 123_456, customerVisible: true } },
  ];

  it.each(['catalog_editor', 'owner'] as const)('holds no charge amount in what the page is drawn from (%s)', (role) => {
    const drawn = toPageProduct({ ...view, lineOverrides: overrides }, role);
    expect(JSON.stringify(drawn)).not.toMatch(/987654|123456/);
    expect(drawn).not.toHaveProperty('lineOverrides');
    expect(drawn.ownCharges).toEqual({ any: true, added: [{ id: 'extra', name: 'Stone setting' }], removed: [] });
  });

  it('still offers to show a charge the product added', async () => {
    const { settle } = setup({ role: 'catalog_editor', over: { method: 'calculator', silverCategoryId: silver.id, lineOverrides: overrides } });
    await settle();
    openMore();
    expect(screen.getByLabelText('Show “Stone setting”')).toBeInTheDocument();
    expect(screen.getAllByText('Only the Owner or a Manager can change this, because the product has its own charges.').length).toBeGreaterThan(0);
  });
});

describe('a change on another device or in another part', () => {
  const at = () => new Date(Date.now() - 2 * 60_000).toISOString();

  it('never names the person as a colleague', async () => {
    const { settle, answer } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await answer(saved(4, { others: [{ field: 'careInstructions', by: 'Asha', at: at(), mine: true }] }));
    expect(screen.getByText('You changed Care on another device 2 min ago.')).toBeInTheDocument();
    expect(screen.queryByText(/Asha changed/)).not.toBeInTheDocument();
  });

  it.each([
    [{ what: 'sizes' as const, by: 'Ravi' }, 'Ravi changed the sizes and stock 2 min ago.'],
    [{ what: 'photos' as const, by: 'Asha', mine: true }, 'You changed the photos on another device 2 min ago.'],
    [{ what: 'pieces' as const, by: null }, 'The pieces were changed 2 min ago.'],
    [{ what: 'charges' as const, by: 'Ravi' }, 'Ravi changed the charges 2 min ago.'],
    [{ what: 'setup' as const, by: 'Ravi' }, 'Ravi changed how it is counted or priced 2 min ago.'],
  ])('says it for a part too (%o)', async (part, words) => {
    const { settle, answer } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await answer(saved(4, { elsewhere: [{ ...part, at: at() }] }));
    expect(screen.getByText(words)).toBeInTheDocument();
  });
});
