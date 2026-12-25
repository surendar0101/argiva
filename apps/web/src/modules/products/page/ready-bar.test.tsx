import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { product as view } from '../../../components/admin/products/fixtures';
import type { ProductView } from '../../../server/admin/product-reads';
import { saved } from '../saves/test-kit';
import { MESSAGES, PUBLISH_CATEGORY_DEACTIVATED } from '../../../lib/refusal-messages';
import { COPIED } from './ready-bar';
import { setup, type, type Given } from './test-page';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});
afterEach(cleanup);

const priced = view.sizes[0]!.price ?? {
  finalPaise: 205000,
  beforeGstPaise: 205000,
  input: { gst: { enabled: false } },
};
/** Nothing missing: a photo, the words, and an available piece with a price. */
const complete = {
  description: 'A kada',
  careInstructions: 'Wipe',
  photos: [{ id: 'a', pieceId: null, alt: 'Kada', src: '/a.webp', width: 400, height: 300 }],
  pieces: [{ ...view.pieces[0]!, price: priced, state: 'available' as const }],
} as unknown as Partial<ProductView>;
const waiting = {
  pendingPriceRequests: [
    { targetType: 'piece' as const, targetId: view.pieces[0]!.id, price: { finalPaise: 205000 } },
  ],
} as unknown as Partial<ProductView>;

const bar = () => within(screen.getByRole('region', { name: 'Publishing' }));
const toast = () => screen.queryByTestId('undo-toast');
const button = (name: string) => bar().getByRole('button', { name });
const tap = (...elements: HTMLElement[]) =>
  act(() => {
    for (const element of elements) fireEvent.click(element);
    return Promise.resolve();
  });
const press = (element: HTMLElement) => tap(element);
const menu = async (choice: string) => {
  await press(button('More actions'));
  await press(within(screen.getByRole('dialog', { name: 'More actions' })).getByRole('button', { name: choice }));
};

async function open(given: Given = {}) {
  const page = setup(given);
  await page.settle();
  return page;
}

describe('the words of the Ready bar', () => {
  it('lists what is missing as links that open, scroll to and focus the field', async () => {
    await open({ over: { careInstructions: '' } });
    const links = bar().getAllByRole('link');
    expect(links.map((link) => link.textContent?.replace(',', ''))).toContain('care');
    expect(bar().getByText(/Missing:/)).toBeInTheDocument();
    const before = window.history.length;
    fireEvent.click(bar().getByRole('link', { name: 'care' }));
    const care = document.getElementById('product-careInstructions')!;
    expect(care).toHaveFocus();
    expect(care.closest('section')).toHaveAttribute('data-flash');
    expect(window.history.length).toBe(before);
    expect(bar().queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    expect(button('Preview')).toBeInTheDocument();
  });

  it('says Ready to publish to the Owner and a Manager, with Publish', async () => {
    for (const role of ['owner', 'manager'] as const) {
      await open({ role, over: complete });
      expect(bar().getByText('Ready to publish')).toBeInTheDocument();
      expect(button('Publish')).toBeEnabled();
      cleanup();
    }
  });

  it('says since when a product is live, with Unpublish in the menu', async () => {
    await open({ over: { ...complete, state: 'published', publishedAt: new Date() } });
    expect(bar().getByText(/^Live since \d/)).toBeInTheDocument();
    await press(button('More actions'));
    const choices = within(screen.getByRole('dialog', { name: 'More actions' })).getAllByRole('button');
    expect(choices.map((one) => one.textContent)).toEqual(expect.arrayContaining(['Unpublish', 'Copy product', 'Archive']));
  });

  it('says what price is waiting on a live product', async () => {
    await open({ over: { ...complete, ...waiting, state: 'published' } });
    expect(bar().getByText('₹2,050 waiting for the Owner')).toBeInTheDocument();
  });

  it('tells a Manager that the price waits for approval, with where it is', async () => {
    await open({ role: 'manager', over: { ...complete, ...waiting, pieces: view.pieces } });
    expect(bar().getByText('Waiting for the Owner to approve the price.', { exact: false })).toBeInTheDocument();
    expect(bar().getByRole('link', { name: 'Sent for approval' })).toHaveAttribute('href', '/admin');
    expect(bar().queryByRole('link', { name: 'price' })).not.toBeInTheDocument();
    expect(bar().queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
  });

  it('gives an Editor no Publish, and says who sets the price', async () => {
    await open({ role: 'catalog_editor', over: { ...complete, pieces: view.pieces } });
    expect(bar().getByText('Ready for a price. The Owner or a Manager sets it.')).toBeInTheDocument();
    expect(bar().queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    cleanup();
    await open({ role: 'catalog_editor', over: { ...complete, pieces: view.pieces, careInstructions: '' } });
    expect(bar().getByRole('link', { name: 'care' })).toBeInTheDocument();
    expect(bar().queryByRole('link', { name: 'price' })).not.toBeInTheDocument();
    expect(bar().getByText('price', { exact: false })).toBeInTheDocument();
    await press(button('More actions'));
    const choices = within(screen.getByRole('dialog', { name: 'More actions' })).getAllByRole('button', { name: /[a-z]/ });
    expect(choices.map((one) => one.textContent).filter(Boolean)).toEqual(['Copy product']);
  });

  it('offers to bring an archived product back as a draft', async () => {
    await open({ over: { state: 'archived' } });
    expect(bar().getByText('Archived. Customers cannot see it.')).toBeInTheDocument();
    expect(button('Bring back as a draft')).toBeEnabled();
  });

  it('asks for the page again once a save filled something the list still names', async () => {
    const page = await open({ over: { careInstructions: '' } });
    router.refresh.mockClear();
    type('Care', 'Wipe');
    fireEvent.blur(document.getElementById('product-careInstructions')!);
    await page.settle();
    await page.answer(saved(2));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('publishing', () => {
  it('is disabled at the first tap, sends the version on screen, and offers Undo', async () => {
    const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok', target: { version: 7 } }));
    const unpublish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok', target: { version: 8 } }));
    const page = setup({ over: complete });
    Object.assign(page.desk, { publish, unpublish });
    await page.settle();
    const first = button('Publish');
    await tap(first, first);
    await page.settle();
    expect(publish).toHaveBeenCalledTimes(1);
    expect((publish.mock.calls[0] as unknown as [FormData])[0].get('expectedVersion')).toBe(String(view.version));
    expect(page.mayStillSave).toHaveBeenCalled();
    expect(toast()).toHaveTextContent('Published Kada.');
    await press(within(toast()!).getByRole('button', { name: 'Undo' }));
    await page.settle();
    expect((unpublish.mock.calls[0] as unknown as [FormData])[0].get('expectedVersion')).toBe('7');
    expect(toast()).toHaveTextContent('Kada is a draft again.');
  });

  it('keeps the toast 10 seconds, but not while it has the focus or the pointer', async () => {
    const page = await open({ over: complete });
    await press(button('Publish'));
    await page.settle();
    await page.advance(9000);
    fireEvent.pointerEnter(toast()!);
    await page.advance(30_000);
    expect(toast()).toBeInTheDocument();
    fireEvent.pointerLeave(toast()!);
    act(() => within(toast()!).getByRole('button', { name: 'Undo' }).focus());
    await page.advance(30_000);
    expect(toast()).toBeInTheDocument();
    act(() => (document.activeElement as HTMLElement).blur());
    await page.advance(999);
    expect(toast()).toBeInTheDocument();
    await page.advance(2);
    expect(toast()).not.toBeInTheDocument();
  });

  it('gives up after a while when saves are still on their way, and never publishes later', async () => {
    const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok' }));
    const page = setup({ over: complete });
    Object.assign(page.desk, { publish });
    await page.settle();
    type('Name', 'Kada, new');
    await press(button('Publish'));
    await page.advance(10_000);
    expect(bar().getByRole('alert')).toHaveTextContent('still being saved, so nothing was published');
    await page.answer(saved(2));
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not publish over something that is not saved', async () => {
    const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok' }));
    const page = setup({ over: complete });
    Object.assign(page.desk, { publish });
    await page.settle();
    type('Name', 'Kada, new');
    await press(button('Publish'));
    await page.answer({ status: 'refused', message: 'Choose a different name.' } as never);
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
    expect(bar().getByRole('alert')).toHaveTextContent('not saved yet');
  });

  it('asks who is signed in first, and says so here', async () => {
    const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok' }));
    const page = setup({ over: complete });
    Object.assign(page.desk, { publish });
    await page.settle();
    page.mayStillSave.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    await press(button('Publish'));
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
    expect(bar().getByRole('link', { name: 'Sign in' })).toHaveAttribute('target', '_blank');
  });

  it('asks about a typed price first, and can go on without it, keeping it', async () => {
    const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok' }));
    const page = setup({ over: complete });
    Object.assign(page.desk, { publish });
    await page.settle();
    const price = () => screen.getByLabelText(`Price of ${view.pieces[0]!.code}`);
    fireEvent.change(price(), { target: { value: '999' } });
    await press(button('Publish'));
    const sheet = () => screen.getByRole('dialog', { name: 'Price not saved' });
    expect(within(sheet()).getByRole('button', { name: 'Save prices' })).toBeInTheDocument();
    await press(within(sheet()).getByRole('button', { name: 'Stay' }));
    expect(publish).not.toHaveBeenCalled();
    await press(button('Publish'));
    await press(within(sheet()).getByRole('button', { name: 'Publish without saving' }));
    await page.settle();
    expect(publish).toHaveBeenCalledTimes(1);
    expect(page.savePrice).not.toHaveBeenCalled();
    expect(price()).toHaveValue('999');
  });

  describe('sends the prices that were seen', () => {
    const piece = view.pieces[0]!;
    const mark = (version: number) => `${piece.id}:${version}`;
    const first = (complete.pieces as ProductView['pieces'])[0]!;
    /** The page with the piece's price at an amount, one version on. */
    const priced = (rupees: number) => {
      const price = { ...first.price!, finalPaise: rupees * 100, beforeGstPaise: rupees * 100 };
      return { ...complete, pieces: [{ ...first, price, priceVersion: piece.priceVersion + 1 }], sizes: [] };
    };
    const repriced = priced(999);
    /** Taps Publish; the page is drawn with another price while it asks who is signed in. */
    async function publishes(role: 'owner' | 'manager', savesFirst: boolean, drawn = repriced) {
      const publish = vi.fn<(data: FormData) => Promise<{ status: 'saved'; message: string }>>(() => Promise.resolve({ status: 'saved', message: 'ok' }));
      const page = setup({ role, over: { ...complete, sizes: [] } });
      Object.assign(page.desk, { publish });
      await page.settle();
      let go: (answer: null) => void = () => {};
      const hold = () => page.mayStillSave.mockImplementationOnce(() => new Promise((resolve) => (go = resolve)));
      if (savesFirst) {
        fireEvent.change(screen.getByLabelText(`Price of ${piece.code}`), { target: { value: '999' } });
        await press(button('Publish'));
        page.savePrice.mockImplementationOnce(() => {
          hold();
          return Promise.resolve({ status: 'saved', message: 'ok' });
        });
        await press(screen.getByRole('button', { name: 'Save prices' }));
      } else {
        hold();
        await press(button('Publish'));
      }
      await page.settle();
      page.redraw(drawn);
      await page.settle();
      go(null);
      await page.settle();
      return publish.mock.calls[0]?.[0].get('seenPrices');
    }

    it('not one that arrived after the tap', async () => {
      expect(await publishes('manager', false)).toBe(mark(piece.priceVersion));
    });
    it('the Owner’s own, just saved from the sheet', async () => {
      expect(await publishes('owner', true)).toBe(mark(piece.priceVersion + 1));
    });
    it('not a colleague’s, put over the Owner’s own meanwhile', async () => {
      expect(await publishes('owner', true, priced(700))).toBe(mark(piece.priceVersion));
    });
    it('waits for the page to show the Owner’s own price, but not for ever', async () => {
      const publish = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'ok' }));
      const page = setup({ over: { ...complete, sizes: [] } });
      Object.assign(page.desk, { publish });
      await page.settle();
      fireEvent.change(screen.getByLabelText(`Price of ${piece.code}`), { target: { value: '999' } });
      page.savePrice.mockResolvedValueOnce({ status: 'saved', message: 'ok' });
      await press(button('Publish'));
      await press(screen.getByRole('button', { name: 'Save prices' }));
      await page.settle();
      expect(button('Saving…')).toHaveAttribute('aria-disabled', 'true');
      expect(publish).not.toHaveBeenCalled();
      await page.advance(3000);
      await page.settle();
      expect(publish).toHaveBeenCalledTimes(1);
    });
    it('a Manager’s save only asks, so a new price is someone else’s', async () => {
      expect(await publishes('manager', true)).toBe(mark(piece.priceVersion));
    });
  });

  it('asks about a photo still being sent, with nothing to press Save for', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const page = setup({ over: complete });
    await page.settle();
    const files = [new File([new Uint8Array(10)], 'ring.jpg', { type: 'image/jpeg' })];
    fireEvent.change(screen.getByLabelText('Choose'), { target: { files } });
    await press(button('Publish'));
    const sheet = within(screen.getByRole('dialog', { name: 'Photo not saved' }));
    expect(sheet.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
    expect(sheet.getByRole('button', { name: 'Publish without saving' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('asks about a typed price before a preview', async () => {
    const tab = { closed: false, location: { href: 'about:blank', replace: vi.fn() }, document: { title: '', body: { textContent: '' } }, focus: vi.fn(), close: vi.fn() };
    const opened = vi.fn(() => tab);
    vi.stubGlobal('open', opened);
    const page = await open({ over: complete });
    fireEvent.change(screen.getByLabelText(`Price of ${view.pieces[0]!.code}`), { target: { value: '999' } });
    await press(button('Preview'));
    expect(opened).not.toHaveBeenCalled();
    await press(within(screen.getByRole('dialog', { name: 'Price not saved' })).getByRole('button', { name: 'Preview anyway' }));
    await page.settle();
    expect(tab.location.replace).toHaveBeenCalledWith('/preview-of/p1');
    vi.unstubAllGlobals();
  });
});

describe('archive and copy', () => {
  it('says what was set aside, and undoes with the archive’s version', async () => {
    const archive = vi.fn(() =>
      Promise.resolve({ status: 'saved' as const, message: 'ok', target: { version: 5 }, setAside: { prices: 2, offers: 0 } }),
    );
    const undoArchive = vi.fn(() => Promise.resolve({ status: 'saved' as const, message: 'Put back. It is live again.' }));
    const page = setup({ over: { ...complete, state: 'published' } });
    Object.assign(page.desk, { archive, undoArchive });
    await page.settle();
    await menu('Archive');
    await page.settle();
    expect(toast()).toHaveTextContent('Archived Kada. 2 waiting prices set aside. They need sending again.');
    await press(within(toast()!).getByRole('button', { name: 'Undo' }));
    await page.settle();
    expect((undoArchive.mock.calls[0] as unknown as [FormData])[0].get('expectedVersion')).toBe('5');
    expect(toast()).toHaveTextContent('Put back. It is live again. What was set aside needs sending again.');
  });

  it('makes a copy once, with the token made when the sheet opened', async () => {
    let done = () => {};
    const copy = vi.fn(() => new Promise<never>((resolve) => (done = resolve as () => void)));
    const page = setup();
    Object.assign(page.desk, { copy });
    await page.settle();
    await menu('Copy product');
    const sheet = () => screen.getByRole('dialog', { name: 'Copy Kada?' });
    expect(sheet()).toHaveTextContent('Not copied: photos, prices, how many, pieces.');
    const make = within(sheet()).getByRole('button', { name: 'Make a copy' });
    await tap(make, make);
    await page.settle();
    expect(copy).toHaveBeenCalledTimes(1);
    expect((copy.mock.calls[0] as unknown as [FormData])[0].get('token')).toBeTruthy();
    expect(within(sheet()).getByRole('button', { name: 'Copying…' })).toBeDisabled();
    expect(window.sessionStorage.getItem(COPIED)).toBe('p1');
    done();
  });

  it('says the code on the copy’s own page', async () => {
    window.sessionStorage.setItem(COPIED, 'another');
    await open();
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    expect(toast()).toHaveTextContent(`Copied as ${view.code}`);
    expect(window.sessionStorage.getItem(COPIED)).toBeNull();
  });
});

const ok = (version = 7) => Promise.resolve({ status: 'saved' as const, message: 'ok', target: { version } });
const refusal = (message: string, reload?: boolean) => Promise.resolve({ status: 'error' as const, message, ...(reload ? { reload } : {}) });
const noAnswer = () => Promise.reject(new Error('lost'));
const withDesk = async (desk: object, given: Given = { over: complete }) => {
  const page = setup(given);
  Object.assign(page.desk, desk);
  await page.settle();
  return page;
};
const later = <T,>() => {
  let done!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (done = resolve));
  return { promise, done };
};
const typePrice = () => fireEvent.change(screen.getByLabelText(`Price of ${view.pieces[0]!.code}`), { target: { value: '999' } });
const pressUndo = async (page: Awaited<ReturnType<typeof withDesk>>) => {
  await press(within(toast()!).getByRole('button', { name: 'Undo' }));
  await page.settle();
};

describe('the bar, when things go wrong', () => {
  it('does not publish over a change typed while the sign-in is being asked about', async () => {
    const publish = vi.fn(() => ok());
    const page = await withDesk({ publish });
    const asked = later<null>();
    page.mayStillSave.mockReturnValueOnce(asked.promise);
    await press(button('Publish'));
    await page.settle();
    type('Name', 'Kada, new');
    await act(() => Promise.resolve(asked.done(null)));
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
    expect(bar().getByRole('alert')).toHaveTextContent('Something on this page is not saved yet, so nothing was published.');
  });

  it('shows the sheet’s save as busy, and never goes on after giving up', async () => {
    const publish = vi.fn(() => ok());
    const page = await withDesk({ publish });
    const price = later<{ status: 'saved'; message: string }>();
    page.savePrice.mockReturnValueOnce(price.promise);
    typePrice();
    await press(button('Publish'));
    await press(screen.getByRole('button', { name: 'Save prices' }));
    await page.settle();
    expect(button('Saving…')).toHaveAttribute('aria-disabled', 'true');
    expect(button('More actions')).toHaveAttribute('aria-disabled', 'true');
    await press(button('Saving…'));
    await page.advance(10_000);
    expect(bar().getByRole('alert')).toHaveTextContent('still being saved, so nothing was published');
    await act(() => Promise.resolve(price.done({ status: 'saved', message: 'ok' })));
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
  });

  it('never goes on after the sheet’s save once the page was left', async () => {
    const publish = vi.fn(() => ok());
    const page = await withDesk({ publish });
    const price = later<{ status: 'saved'; message: string }>();
    page.savePrice.mockReturnValueOnce(price.promise);
    typePrice();
    await press(button('Publish'));
    await press(screen.getByRole('button', { name: 'Save prices' }));
    page.unmount();
    await act(() => Promise.resolve(price.done({ status: 'saved', message: 'ok' })));
    await page.settle();
    expect(publish).not.toHaveBeenCalled();
  });

  it('keeps Undo after a refusal that can be tried again', async () => {
    for (const first of [noAnswer, () => refusal('Someone else changed this at the same moment. Please try again.')]) {
      const unpublish = vi.fn(() => ok(8)).mockImplementationOnce(first as never);
      const page = await withDesk({ publish: () => ok(), unpublish });
      await press(button('Publish'));
      await page.settle();
      await page.advance(9000);
      await pressUndo(page);
      expect(toast()).toHaveTextContent('Published Kada.');
      await page.advance(9000);
      await pressUndo(page);
      expect(unpublish).toHaveBeenCalledTimes(2);
      expect(toast()).toHaveTextContent('Kada is a draft again.');
      cleanup();
    }
  });

  it('removes Undo once it can no longer work', async () => {
    for (const [message, reload] of [[MESSAGES.stale, true], [MESSAGES.nothing_changed, false], [MESSAGES.undo_expired, false]] as const) {
      const page = await withDesk({ archive: () => ok(), undoArchive: () => refusal(message, reload) }, { over: complete });
      await menu('Archive');
      await page.settle();
      await pressUndo(page);
      expect(toast()).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('never offers Undo of archive for as long as the server’s minute', async () => {
    const page = await withDesk({ archive: () => ok(), undoArchive: noAnswer });
    await menu('Archive');
    await page.settle();
    fireEvent.pointerEnter(toast()!);
    await page.advance(45_000);
    fireEvent.pointerLeave(toast()!);
    await page.advance(1000);
    await pressUndo(page);
    await page.advance(5000);
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('keeps one token for a copy until it is made or clearly refused', async () => {
    const copy = vi
      .fn<(data: FormData) => Promise<unknown>>()
      .mockImplementationOnce(noAnswer)
      .mockImplementationOnce(() => refusal('This could not be done.'))
      .mockImplementation(() => new Promise(() => {}));
    const page = await withDesk({ copy }, {});
    const sheet = () => screen.getByRole('dialog', { name: 'Copy Kada?' });
    const make = async () => {
      await menu('Copy product');
      await press(within(sheet()).getByRole('button', { name: 'Make a copy' }));
      await page.settle();
    };
    await make();
    expect(within(sheet()).getByRole('alert')).toHaveTextContent('No answer came. Try again here: it will not make a second copy.');
    await press(within(sheet()).getByRole('button', { name: 'Close' }));
    await make();
    await press(within(sheet()).getByRole('button', { name: 'Close' }));
    await make();
    const tokens = copy.mock.calls.map(([data]) => data.get('token'));
    expect(tokens[1]).toBe(tokens[0]);
    expect(tokens[2]).not.toBe(tokens[1]);
  });

  it('forgets the copy mark when no copy was made', async () => {
    const copy = vi.fn(() => refusal('This could not be done.'));
    const page = await withDesk({ copy }, {});
    await menu('Copy product');
    await press(screen.getByRole('button', { name: 'Make a copy' }));
    await page.settle();
    expect(copy).toHaveBeenCalled();
    expect(window.sessionStorage.getItem(COPIED)).toBeNull();
  });

  it('forgets the copy mark when the page was left while waiting', async () => {
    const copy = vi.fn(() => ok());
    const page = await withDesk({ copy }, {});
    type('Name', 'Kada, new');
    await menu('Copy product');
    await press(screen.getByRole('button', { name: 'Make a copy' }));
    expect(window.sessionStorage.getItem(COPIED)).toBe('p1');
    page.unmount();
    await page.advance(10_000);
    expect(copy).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(COPIED)).toBeNull();
  });

  it('says why the server would refuse, in place of Ready and Publish', async () => {
    await open({ over: complete, blockers: ['category_off', 'sample_photo'] });
    expect(bar().queryByText(/Ready to publish/)).not.toBeInTheDocument();
    expect(bar().getByText(PUBLISH_CATEGORY_DEACTIVATED)).toBeInTheDocument();
    expect(bar().getByText(MESSAGES.sample_photo)).toBeInTheDocument();
    expect(bar().queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
  });

  it('keeps the focus on Publish while busy and after a refusal', async () => {
    const answer = later<{ status: 'error'; message: string }>();
    const page = await withDesk({ publish: () => answer.promise });
    const publish = button('Publish');
    publish.focus();
    await press(publish);
    await page.settle();
    expect(publish).not.toBeDisabled();
    expect(publish).toHaveAttribute('aria-disabled', 'true');
    await act(() => Promise.resolve(answer.done({ status: 'error', message: 'No.' })));
    await page.settle();
    expect(publish).toHaveFocus();
  });

  it('puts the focus on the bar’s title when the toast is closed', async () => {
    const page = await withDesk({ publish: () => ok() });
    await press(button('Publish'));
    await page.settle();
    const close = within(toast()!).getByRole('button', { name: 'Close this message' });
    act(() => close.focus());
    await press(close);
    expect(bar().getByRole('heading', { name: 'Publishing' })).toHaveFocus();
  });
});
