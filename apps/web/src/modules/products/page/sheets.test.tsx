import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saved } from '../saves/test-kit';
import { diffWords } from './diff-words';
import { blur, control, openMore, setup, status, type } from './test-page';

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const writeText = vi.fn<(text: string) => Promise<void>>();
beforeEach(() => {
  vi.clearAllMocks();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  window.history.replaceState({}, '', '/admin/products/p1');
});
afterEach(cleanup);

const dialog = () => screen.getByRole('dialog');
const noDialog = () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
const inSheet = () => within(dialog());
/** The last of the name: a sheet's own "Close" comes after the cross in its corner. */
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(inSheet().getAllByRole('button', { name }).at(-1)!);
    await Promise.resolve();
  });
};
const ago = () => new Date(Date.now() - 2 * 60_000).toISOString();

/** A name typed, sent and answered. */
async function clash(who: { mine: boolean; by: string | null }, given = setup()) {
  await given.settle();
  type('Name', 'My wide kada');
  blur('Name');
  await given.settle();
  await given.answer({ status: 'conflict', theirs: 'My thin kada', at: ago(), ...who } as never);
  return given;
}

describe('which words differ', () => {
  const marked = (parts: { text: string; differs: boolean }[]) => parts.filter((part) => part.differs).map((part) => part.text);

  it('marks what each side has that the other lacks, keeping every character', () => {
    const [mine, theirs] = diffWords('My wide kada\nfor her', 'My thin kada\nfor her');
    expect(marked(mine)).toEqual(['wide']);
    expect(marked(theirs)).toEqual(['thin']);
    expect(mine.map((part) => part.text).join('')).toBe('My wide kada\nfor her');
  });

  it('marks added words as one run', () => {
    const [mine, theirs] = diffWords('A kada', 'A very broad kada');
    expect(marked(mine)).toEqual([]);
    expect(marked(theirs)).toEqual(['very broad']);
  });

  it('marks everything when the texts are too long to compare word by word', () => {
    const long = 'a '.repeat(3000);
    expect(marked(diffWords(long, `${long}b`)[0])).toEqual([long.trimEnd()]);
  });
});

describe('the clash sheet', () => {
  it('opens for a colleague with both values and the differing words marked for everyone', async () => {
    await clash({ mine: false, by: 'Ravi' });
    expect(dialog()).toHaveAccessibleName('Ravi changed this 2 min ago');
    expect(inSheet().getByText('Name')).toBeInTheDocument();
    expect(inSheet().getByRole('heading', { name: 'Yours' })).toBeInTheDocument();
    expect(inSheet().getByRole('heading', { name: /^Theirs \(Ravi, / })).toBeInTheDocument();
    const words = [...dialog().querySelectorAll('u')];
    expect(words.map((word) => word.querySelector('[data-words]')!.textContent)).toEqual(['wide', 'thin']);
    expect(words[0]).toHaveTextContent('(differs: wide)');
    for (const name of ['Keep mine', 'Use theirs', 'Copy mine']) expect(inSheet().getByRole('button', { name })).toBeInTheDocument();
  });

  it('saves mine against their value', async () => {
    const { server, settle } = await clash({ mine: false, by: 'Ravi' });
    await press('Keep mine');
    await settle();
    noDialog();
    expect(server.requests[1]).toMatchObject({ field: 'name', base: 'My thin kada', value: 'My wide kada' });
  });

  it('takes theirs', async () => {
    const { server, settle } = await clash({ mine: false, by: 'Ravi' });
    await press('Use theirs');
    await settle();
    noDialog();
    expect(control('Name')).toHaveValue('My thin kada');
    expect(server.requests).toHaveLength(1);
  });

  it('copies mine', async () => {
    await clash({ mine: false, by: 'Ravi' });
    await press('Copy mine');
    expect(writeText).toHaveBeenCalledWith('My wide kada');
    expect(inSheet().getByText('Copied.')).toBeInTheDocument();
    expect(dialog()).toBeInTheDocument();
  });

  it('says so when it cannot copy, and leaves the text to be selected', async () => {
    writeText.mockRejectedValue(new Error('no'));
    await clash({ mine: false, by: 'Ravi' });
    await press('Copy mine');
    expect(inSheet().getByText('Could not copy. Select the text above and copy it yourself.')).toBeInTheDocument();
    expect(dialog()).toHaveTextContent('My');
  });

  it('can be closed and opened again from the field, losing neither value', async () => {
    const { settle } = await clash({ mine: false, by: 'Ravi' });
    await press('Close');
    noDialog();
    expect(control('Name')).toHaveValue('My wide kada');
    expect(screen.getByTestId('state-name')).toHaveTextContent('Saved there: “My thin kada”');
    await settle();
    noDialog();
    fireEvent.click(within(screen.getByTestId('state-name')).getByRole('button', { name: 'Compare' }));
    expect(dialog()).toHaveTextContent('thin');
  });

  it('uses other words for the person’s own change elsewhere', async () => {
    await clash({ mine: true, by: 'Asha' });
    expect(dialog()).toHaveAccessibleName('You changed this on another device 2 min ago');
    expect(inSheet().getByRole('heading', { name: 'Here' })).toBeInTheDocument();
    expect(inSheet().getByRole('heading', { name: /^Saved from your other device/ })).toBeInTheDocument();
    for (const name of ['Keep this one', 'Use the saved one', 'Copy this one']) {
      expect(inSheet().getByRole('button', { name })).toBeInTheDocument();
    }
    expect(dialog()).not.toHaveTextContent('Asha');
  });

  it('asks between two texts of the person’s own, and can copy either', async () => {
    const { settle, server } = setup({
      kept: {
        person: 'u1', space: 'real', productId: 'p1', field: 'name', base: 'Kada', value: 'Typed now', earlier: 'Typed before',
        token: 'kept-1', seenVersion: 2, at: Date.now(), order: 1,
      },
    });
    await settle();
    expect(dialog()).toHaveAccessibleName('You typed this in two ways');
    expect(inSheet().getByRole('heading', { name: 'Typed now' })).toBeInTheDocument();
    expect(inSheet().getByRole('heading', { name: 'Typed earlier, not saved' })).toBeInTheDocument();
    await press('Copy what is typed now');
    await press('Copy the earlier one');
    expect(writeText.mock.calls).toEqual([['Typed now'], ['Typed before']]);
    expect(server.requests).toHaveLength(0);
    await press('Use the earlier one');
    await settle();
    noDialog();
    expect(control('Name')).toHaveValue('Typed before');
    expect(server.requests[0]).toMatchObject({ field: 'name', value: 'Typed before' });
  });

  it('shows several one after another', async () => {
    const { settle, answer, server } = setup();
    await settle();
    type('Name', 'My wide kada');
    blur('Name');
    type('Care', 'Wipe it.');
    blur('Care');
    await settle();
    await answer({ status: 'conflict', theirs: 'My thin kada', mine: false, by: 'Ravi', at: ago() } as never);
    await answer({ status: 'conflict', theirs: 'Keep dry.', mine: false, by: 'Ravi', at: ago() } as never);
    expect(inSheet().getByText('Name')).toBeInTheDocument();
    await press('Use theirs');
    expect(inSheet().getByText('Care')).toBeInTheDocument();
    await press('Use theirs');
    noDialog();
    expect(server.requests).toHaveLength(2);
  });
});

describe('the sign-in ended sheet', () => {
  async function ended() {
    const given = setup();
    await given.settle();
    type('Name', 'Kada two');
    blur('Name');
    await given.settle();
    await given.answer({ status: 'signed_out' } as never);
    return given;
  }

  it('says what is kept and opens sign-in in a new tab', async () => {
    await ended();
    expect(dialog()).toHaveAccessibleName('Your sign-in ended');
    expect(dialog()).toHaveTextContent('Your sign-in ended. Your 1 change is kept.');
    expect(inSheet().getByRole('link', { name: 'Sign in again' })).toHaveAttribute('target', '_blank');
  });

  it('stays closed while the sign-in is still gone, and the change goes when it is back', async () => {
    const { server, settle, identity, answer } = await ended();
    await press('Close');
    noDialog();
    for (let i = 0; i < 2; i += 1) {
      act(() => identity.set('u1'));
      act(() => void window.dispatchEvent(new Event('focus')));
      await settle();
      noDialog();
      if (server.waiting()) await answer({ status: 'signed_out' } as never);
      noDialog();
    }
    // The sign-in is back: coming to the page sends by itself.
    act(() => identity.set(null));
    act(() => identity.set('u1'));
    await settle();
    await answer(saved(3));
    expect(server.values().at(-1)).toBe('Kada two');
    expect(status()).toHaveTextContent('All changes saved');
    noDialog();
  });
});

describe('the sheet for a product that moved', () => {
  async function moved(state: 'published' | 'archived' | 'draft' = 'archived', given = setup()) {
    await given.settle();
    type('Name', 'Kada two');
    blur('Name');
    await given.settle();
    await given.answer({ status: 'moved', state, by: 'Ravi', at: '2026-12-24T05:11:00.000Z' } as never);
    return given;
  }

  it('says who did what and how much is kept, and copies it', async () => {
    await moved();
    expect(dialog()).toHaveTextContent('Ravi archived this at 10:41 am. Your 1 change is kept on this page.');
    expect(dialog()).toHaveTextContent('Kada two');
    expect(router.refresh).toHaveBeenCalled();
    await press('Copy');
    expect(writeText).toHaveBeenCalledWith('Name: Kada two');
    await press('Close');
    noDialog();
    fireEvent.click(screen.getByRole('button', { name: 'See what is kept' }));
    expect(dialog()).toHaveTextContent('Kada two');
  });

  it('starts saving afresh once the product is restored, with the change still kept', async () => {
    const { redraw, settle, server, answer } = await moved();
    await press('Close');
    redraw({ state: 'archived', version: 3 });
    await settle();
    expect(screen.getAllByText('Kada two').length).toBeGreaterThan(0);
    redraw({ state: 'draft', version: 4 });
    await settle();
    expect(control('Name')).toHaveValue('Kada two');
    expect(control('Name')).toBeEnabled();
    fireEvent.click(within(screen.getByTestId('state-name')).getByRole('button', { name: 'Try again' }));
    await settle();
    await answer(saved(5));
    expect(server.requests.at(-1)).toMatchObject({ field: 'name', value: 'Kada two', seenVersion: 4 });
    expect(status()).toHaveTextContent('All changes saved');
  });

  it.each(['published', 'draft'] as const)('starts saving afresh once the fresh page shows it %s, sending nothing kept by itself', async (state) => {
    const was = state === 'published' ? ('draft' as const) : ('published' as const);
    const given = setup({ over: { state: was } });
    const { redraw, settle, server, answer, advance } = await moved(state, given);
    redraw({ state, version: 3 });
    await settle();
    // Not under an open sheet.
    expect(dialog()).toHaveTextContent('Kada two');
    await press('Close');
    await settle();
    await advance(20_000);
    expect(screen.queryByRole('button', { name: 'See what is kept' })).not.toBeInTheDocument();
    expect(control('Name')).toHaveValue('Kada two');
    expect(server.requests).toHaveLength(1);
    type('Care', 'Wipe.');
    blur('Care');
    await settle();
    expect(server.requests.at(-1)).toMatchObject({ field: 'careInstructions', value: 'Wipe.' });
    await answer(saved(4));
    expect(server.requests).toHaveLength(2);
    fireEvent.click(within(screen.getByTestId('state-name')).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(server.requests.at(-1)).toMatchObject({ field: 'name', value: 'Kada two' });
  });

  it('keeps an Editor read-only on a product published meanwhile', async () => {
    const { redraw, settle, server } = await moved('published', setup({ role: 'catalog_editor' }));
    await press('Close');
    redraw({ state: 'published', version: 3 });
    await settle();
    expect(screen.queryByLabelText('Name', { selector: 'input' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See what is kept' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
    expect(server.requests).toHaveLength(1);
  });

  it('asks for a reload when saving cannot start afresh without losing what is typed', async () => {
    const given = setup();
    await given.settle();
    openMore();
    // Text that cannot be read is nowhere but on the screen.
    type('Low-stock limit', '12x');
    const { redraw, settle } = await moved('published', given);
    await press('Close');
    redraw({ state: 'published', version: 3 });
    await settle();
    expect(control('Low-stock limit')).toHaveValue('12x');
    expect(screen.getByText(/Reload to go on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });
});

describe('when someone else signs in', () => {
  it('leaves no word of what was typed in the page', async () => {
    const { identity, settle } = await clash({ mine: false, by: 'Ravi' });
    act(() => identity.set('u2'));
    await settle();
    noDialog();
    expect(document.body.innerHTML).not.toContain('wide');
    expect(document.body.innerHTML).not.toContain('thin');
  });
});

describe('leaving the page', () => {
  const unload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const followed = vi.fn();
  function link(href = '/admin/orders') {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.textContent = 'Orders';
    // jsdom cannot move to another page; this stands in for the router's own handler.
    anchor.addEventListener('click', (event) => {
      event.preventDefault();
      followed();
    });
    document.body.append(anchor);
    return anchor;
  }
  afterEach(() => document.querySelectorAll('body > a').forEach((anchor) => anchor.remove()));
  const click = (anchor: HTMLElement) =>
    act(async () => {
      fireEvent.click(anchor);
      await Promise.resolve();
    });

  it('lets a person leave when everything typed is on the server or kept on the device', async () => {
    const { settle, online } = setup();
    await settle();
    act(() => online.set(false));
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    expect(unload()).toBe(false);
    await click(link());
    expect(followed).toHaveBeenCalledTimes(1);
    noDialog();
  });

  it('asks while a save is on its way, and goes on by itself once it has arrived', async () => {
    const { settle, answer } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    expect(unload()).toBe(true);
    await click(link());
    expect(followed).not.toHaveBeenCalled();
    // A quick save is waited for without a sheet.
    noDialog();
    await answer(saved(3));
    expect(followed).toHaveBeenCalledTimes(1);
    noDialog();
    expect(unload()).toBe(false);
  });

  it.each([
    ['a clash', { status: 'conflict', theirs: 'Theirs', mine: false, by: 'Ravi', at: null }],
    ['a refusal', { status: 'refused', message: 'That name is taken.' }],
  ])('stays when the awaited save comes back as %s', async (_, given) => {
    const { settle, answer, advance } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await click(link());
    await answer(given as never);
    await advance(1000);
    expect(followed).not.toHaveBeenCalled();
    expect(screen.getByTestId('state-name')).not.toBeEmptyDOMElement();
    expect(screen.queryByRole('button', { name: 'Leave without saving' })).not.toBeInTheDocument();
  });

  it('adds no second extra step when the guard is mounted again after a refresh', async () => {
    const pushed = vi.spyOn(window.history, 'pushState');
    const { redraw, settle, answer } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    expect(pushed).toHaveBeenCalledTimes(1);
    await answer({ status: 'moved', state: 'archived', by: 'Ravi', at: null } as never);
    // A refresh by Next rewrites the state without the mark; restoring then mounts the guard again.
    window.history.replaceState({}, '');
    redraw({ state: 'archived', version: 3 });
    await settle();
    redraw({ state: 'draft', version: 4 });
    await settle();
    type('Care', 'Wipe.');
    blur('Care');
    await settle();
    expect(unload()).toBe(true);
    expect(pushed).toHaveBeenCalledTimes(1);
    pushed.mockRestore();
  });

  it('goes to the products list when there is no earlier page to leave to', async () => {
    // A tab opened on the product: itself, and the extra step.
    Object.defineProperty(window.history, 'length', { configurable: true, get: () => 2 });
    try {
      const { settle, advance } = setup();
      await settle();
      type('Name', 'Kada two');
      blur('Name');
      await settle();
      // Back, off the extra step.
      window.history.replaceState({}, '');
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      await advance(1000);
      await press('Leave without saving');
      expect(router.replace).toHaveBeenCalledWith('/admin/products');
    } finally {
      delete (window.history as { length?: number }).length;
    }
  });

  it('shows the sheet for a slow save, with Stay and Leave without saving', async () => {
    const { settle, advance } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    await click(link());
    await advance(1000);
    expect(dialog()).toHaveAccessibleName('1 change not saved');
    await press('Stay');
    noDialog();
    expect(followed).not.toHaveBeenCalled();
    await click(link());
    await advance(1000);
    await press('Leave without saving');
    expect(followed).toHaveBeenCalledTimes(1);
    noDialog();
  });

  it('leaves other links alone: a new tab, the shop, and the same page', async () => {
    const { settle } = setup();
    await settle();
    type('Name', 'Kada two');
    blur('Name');
    await settle();
    const tab = link();
    tab.target = '_blank';
    await click(tab);
    await click(link('/shop'));
    await click(link('/admin/products/p1#section-price'));
    expect(followed).toHaveBeenCalledTimes(3);
    noDialog();
  });
});
