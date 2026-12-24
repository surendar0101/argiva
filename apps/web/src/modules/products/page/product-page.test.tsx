import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeIndexedDb } from '../../../../test/fake-indexed-db';
import { choices, product as view, silver } from '../../../components/admin/products/fixtures';
import { LEAVING } from '../../../lib/kept-database';
import type { ProductView } from '../../../server/admin/product-reads';
import type { ProductDesk } from '../desk';
import { createKeptStore } from '../saves/kept-store';
import { fakeServer, madeUpClock, saved, signal } from '../saves/test-kit';
import { fieldValues } from './field-values';
import { toPageProduct } from './page-product';
import { ProductPage } from './product-page';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

type Role = 'owner' | 'manager' | 'catalog_editor';

const WEDDING = '00000000-0000-4000-8000-000000000001';
const UNLOADED = '00000000-0000-4000-8000-0000000000ff';
const loaded = { ...choices, occasions: [{ id: WEDDING, name: 'Wedding', retired: false }] };

interface Given {
  role?: Role;
  over?: Partial<ProductView>;
  piece?: string;
}

function setup({ role = 'owner', over = {}, piece }: Given = {}) {
  const clock = madeUpClock();
  const db = fakeIndexedDb();
  const online = signal(true);
  const identity = signal<string | null>('u1');
  const server = fakeServer();
  const act_ = vi.fn(() => Promise.resolve({ status: 'saved', message: 'ok' } as const));
  const saveSetup = vi.fn<ProductDesk['saveSetup']>(() => Promise.resolve({ status: 'saved', version: 9 }));
  let tokens = 0;
  const desk: ProductDesk = {
    space: 'real',
    role,
    person: 'u1',
    saves: () => ({
      person: 'u1',
      send: server.send,
      store: createKeptStore({ factory: db.factory, person: 'u1' }),
      now: clock.now,
      wait: clock.wait,
      token: () => `t${(tokens += 1)}`,
      online,
      identity,
      locks: undefined,
    }),
    saveField: server.send,
    saveSetup,
    addPieces: act_,
    movePiece: act_,
    savePrice: act_,
    saveOffer: act_,
    publish: act_,
    unpublish: act_,
    archive: act_,
    restore: act_,
    undoArchive: act_,
    copy: act_,
    photos: {} as ProductDesk['photos'],
  };
  const full = { ...view, ...over };
  const page = (next: ProductView = full) => (
    <ProductPage desk={desk} product={toPageProduct(next, role)} choices={loaded} openedPiece={piece} />
  );
  const drawn = render(page());
  const settle = () => act(() => clock.settle());
  return {
    ...drawn,
    desk,
    clock,
    online,
    identity,
    server,
    saveSetup,
    settle,
    advance: (ms: number) => act(() => clock.advance(ms)),
    answer: (given = saved(3)) =>
      act(async () => {
        server.answer(given);
        await clock.settle();
      }),
    redraw: (next: Partial<ProductView>) => drawn.rerender(page({ ...full, ...next })),
  };
}

/** A field's control. The "?" sheets carry the same names. */
const control = (label: string) => screen.getByLabelText(label, { selector: 'input, select, textarea' });
const type = (label: string, value: string) => fireEvent.change(control(label), { target: { value } });
const blur = (label: string) => fireEvent.blur(control(label));
const status = () => screen.getByRole('status');
const openMore = () => fireEvent.click(screen.getByText('More details', { selector: 'summary h2' }));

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
      ['Sizes and stock', 'Price', 'More details', 'Check and publish'],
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
      (control) => !control.closest('details, dialog'),
    );
    expect(fields.length).toBeLessThanOrEqual(9);
  });

  it('links to the step pages for photos, sizes, price and publishing', async () => {
    const { settle } = setup();
    await settle();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const step of ['photos', 'sizes', 'price', 'check']) expect(hrefs).toContain(`/admin/products/p1/${step}`);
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
    expect(screen.getByRole('button', { name: 'Copy this product' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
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
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('target', '_blank');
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
    const { desk } = setup();
    cleanup();
    router.refresh.mockClear();
    const first = render(<ProductPage desk={desk} product={given} choices={loaded} />);
    expect(router.refresh).not.toHaveBeenCalled();
    first.unmount();
    render(<ProductPage desk={desk} product={given} choices={loaded} />);
    expect(router.refresh).toHaveBeenCalledTimes(1);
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
