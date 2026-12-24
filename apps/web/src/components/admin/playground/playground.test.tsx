import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Playground, type RealCategories } from './playground';
import { hasTried, PRACTICE_KEY, samplePractice, type PracticeData } from './practice-store';

// The real screens ask for the router; practice gives them its own way around.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const real: RealCategories = {
  ok: true,
  categories: [
    {
      id: 'real-1',
      name: 'Hand-made',
      ratePaisePerGram: 12000,
      active: true,
      lines: [{ id: 'd', name: 'Design', basis: 'fixed', value: 10000, customerVisible: false }],
    },
  ],
};

const fetched = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('fetch', fetched);
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(fetched);
});
afterEach(() => {
  cleanup();
  expect(fetched).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = (props: Partial<{ real: RealCategories }> = {}) => render(<Playground role="owner" userId="me" real={props.real ?? real} />);
const region = (name: string | RegExp) => within(screen.getByRole('region', { name }));
const kada = () => region('Practice kada');
const ring = () => region('Practice toe ring');
const category = () => region('Practice 92.5');
const publishList = () => region('Practice publish list');
const settings = () => region('Practice rounding and GST');

async function retype(box: HTMLElement, text: string) {
  await userEvent.clear(box);
  if (text) await userEvent.type(box, text);
  await userEvent.tab();
}
const rate = (text: string) => retype(category().getByLabelText('Silver rate per gram (rupees)'), text);
const ownPrice = (text: string) => retype(kada().getByLabelText('Your own price (rupees, optional)'), text);
const gstOn = () => userEvent.click(settings().getByRole('checkbox', { name: 'Add GST (practice)' }));
const prices = (card: ReturnType<typeof kada>) => ({
  saved: card.getByTestId('saved-price').textContent,
  now: card.getByTestId('new-price').textContent,
});
const publish = () => userEvent.click(publishList().getByRole('button', { name: 'Publish ticked prices (practice)' }));

describe('the playground', () => {
  it('is marked PRACTICE and starts with the made-up samples, with nothing to publish', () => {
    open();
    expect(screen.getByRole('note', { name: 'Practice' })).toHaveTextContent(/PRACTICE.*nothing here changes your shop or your real settings/i);
    expect(prices(kada())).toEqual({ saved: '₹3,192', now: '₹3,192' });
    expect(prices(ring())).toEqual({ saved: '₹500', now: '₹500' });
    for (const card of [kada(), ring(), category()]) expect(card.getByText(/^Made-up sample/)).toBeInTheDocument();
    expect(publishList().getByText(/Nothing to publish/)).toBeInTheDocument();
    expect(hasTried(window.localStorage, 'me')).toBe(false);
  });

  it('shows before and after with the sentence, keeps it on this device and counts as tried', async () => {
    open();
    await rate('110');
    expect(prices(kada())).toEqual({ saved: '₹3,192', now: '₹3,433' });
    expect(kada().getByText('Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.')).toBeInTheDocument();
    expect(publishList().getByRole('checkbox', { name: /Practice kada/ })).toBeChecked();
    expect(publishList().queryByRole('checkbox', { name: /toe ring/ })).not.toBeInTheDocument();
    const stored = JSON.parse(window.localStorage.getItem(PRACTICE_KEY)!) as PracticeData;
    expect(stored.categories[0]!.ratePaisePerGram).toBe(11000);
    expect(hasTried(window.localStorage, 'me')).toBe(true);
    await waitFor(() => expect(screen.getByTestId('announcement')).toHaveTextContent('Practice kada: Silver went up ₹10 per gram'), {
      timeout: 3000,
    });
    cleanup();
    open();
    expect(prices(kada())).toEqual({ saved: '₹3,192', now: '₹3,433' });
  });

  it('explains how the new price is made up', async () => {
    open();
    await rate('110');
    const details = kada().getByRole('list', { name: 'How Practice kada is worked out' });
    expect(details).toHaveTextContent('24.1 g × ₹110 per gram');
    expect(details).toHaveTextContent('Design charge: ₹300');
    expect(details).toHaveTextContent('24.1 g × ₹20 per gram');
  });

  it('publishes ticked rows and leaves unticked rows at their saved price', async () => {
    open();
    await rate('110');
    await userEvent.click(publishList().getByRole('checkbox', { name: /Practice kada/ }));
    await publish();
    expect(publishList().getByRole('status')).toHaveTextContent('Nothing was ticked');
    expect(prices(kada()).saved).toBe('₹3,192');
    await userEvent.click(publishList().getByRole('checkbox', { name: /Practice kada/ }));
    await publish();
    expect(prices(kada())).toEqual({ saved: '₹3,433', now: '₹3,433' });
    const done = publishList().getByRole('status');
    expect(done).toHaveTextContent('Practice publish done. Saved: Practice kada ₹3,433.');
    expect(done).toHaveFocus();
  });

  it('flags an own price, leaves it unticked, and keeps it unless ticked', async () => {
    open();
    await ownPrice('3200');
    await userEvent.click(kada().getByRole('button', { name: 'Save my own price (practice)' }));
    expect(prices(kada())).toEqual({ saved: '₹3,200', now: '₹3,200' });
    await rate('110');
    const tick = publishList().getByRole('checkbox', { name: /Practice kada/ });
    expect(tick).not.toBeChecked();
    expect(tick).toHaveAccessibleDescription(/Hand-set price.*Left unticked, it stays ₹3,200.*Ticking replaces your own price with the calculated ₹3,433/);
    await publish();
    expect(prices(kada()).saved).toBe('₹3,200');
    await userEvent.click(tick);
    await publish();
    expect(prices(kada())).toEqual({ saved: '₹3,433', now: '₹3,433' });
    expect(kada().getByLabelText('Your own price (rupees, optional)')).toHaveValue('');
  });

  it('says plainly when switching GST on leaves an own price without GST', async () => {
    open();
    await ownPrice('3200');
    await userEvent.click(kada().getByRole('button', { name: 'Save my own price (practice)' }));
    await gstOn();
    const tick = publishList().getByRole('checkbox', { name: /Practice kada/ });
    expect(tick).not.toBeChecked();
    expect(tick).toHaveAccessibleDescription(/Your own price ₹3,200 was saved without GST\. Left unticked, it stays ₹3,200 and no GST is added\./);
    expect(tick).toHaveAccessibleDescription(/With GST your own price would come to ₹3,296.*Save my own price/);
    // The piece rate price is ticked, and says the same if left out.
    const piece = publishList().getByRole('checkbox', { name: /toe ring/ });
    expect(piece).toBeChecked();
    expect(piece).toHaveAccessibleDescription(/saved without GST\. Left unticked, it stays ₹500 and no GST is added/);
    await publish();
    expect(prices(kada()).saved).toBe('₹3,200');
    expect(prices(ring()).saved).toBe('₹515');
  });

  it('says no GST is added to a saved own price even when there is no new price', async () => {
    open();
    await ownPrice('3200');
    await userEvent.click(kada().getByRole('button', { name: 'Save my own price (practice)' }));
    await gstOn();
    await rate('');
    expect(publishList().getByRole('checkbox', { name: /Practice kada/ })).toHaveAccessibleDescription(
      /No new price: Add the silver rate\. Left as it is, it stays ₹3,200 and no GST is added\./,
    );
  });

  it('forgets tick choices when a value changes', async () => {
    open();
    await ownPrice('3200');
    await userEvent.click(publishList().getByRole('checkbox', { name: /Practice kada/ }));
    await rate('110');
    expect(publishList().getByRole('checkbox', { name: /Practice kada/ })).not.toBeChecked();
  });

  it('keeps the saved price when there is no new price, and cannot tick it', async () => {
    open();
    await retype(kada().getByLabelText('Weight (grams)'), '');
    expect(prices(kada())).toEqual({ saved: '₹3,192', now: 'No price' });
    expect(kada().getByText(/No new price can be worked out\. Add the weight\. The saved price, ₹3,192, stays\./)).toBeInTheDocument();
    expect(publishList().getByRole('checkbox', { name: /Practice kada/ })).toBeDisabled();
    expect(publishList().getByRole('checkbox', { name: /Practice kada/ })).not.toBeChecked();
  });

  it('refuses unreadable input beside its box, without rounding it, and holds publishing', async () => {
    open();
    await rate('110');
    const box = category().getByLabelText('Silver rate per gram (rupees)');
    await retype(box, '110.005');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/Use at most 2 digits after the point/);
    expect(prices(kada()).now).toBe('₹3,433');
    expect(screen.getByText(/A box above needs fixing/)).toBeInTheDocument();
    expect(publishList().getByRole('button', { name: /Publish/ })).toBeDisabled();
    await retype(box, '120');
    expect(box).not.toHaveAttribute('aria-invalid');
    expect(publishList().getByRole('button', { name: /Publish/ })).toBeEnabled();
  });

  it.each([
    ['rate', '0', 'Enter a rate of more than zero, or leave it empty.'],
    ['rate', '-5', 'The amount cannot be less than zero.'],
    ['rate', '999999999', 'Enter a rate of at most ₹2,14,74,836.47 per gram.'],
  ])('refuses a %s of %s', async (_what, typed, words) => {
    open();
    await rate(typed);
    expect(category().getByLabelText('Silver rate per gram (rupees)')).toHaveAccessibleDescription(new RegExp(words.replace(/[.]/g, '\\.')));
  });

  it('lets charges be changed, added and removed', async () => {
    open();
    const amount = category().getAllByLabelText('Amount (rupees)')[0]!;
    await retype(amount, '400');
    expect(prices(kada()).now).toBe('₹3,292');
    expect(kada().getByText('The charge “Design charge” changed, so this 24.1 g piece rose by ₹100.')).toBeInTheDocument();
    await userEvent.click(category().getByRole('button', { name: 'Remove charge 1' }));
    expect(prices(kada()).now).toBe('₹2,892');
    await userEvent.click(category().getByRole('button', { name: 'Add a charge' }));
    // Incomplete: said beside the box, and the last complete charges stay in use.
    expect(prices(kada()).now).toBe('₹2,892');
    const names = category().getAllByLabelText('Charge name');
    await userEvent.type(names[1]!, 'Polish');
    await userEvent.selectOptions(category().getAllByLabelText('Worked out as')[1]!, 'percent');
    await userEvent.type(category().getByLabelText('Percentage'), '10');
    await userEvent.selectOptions(category().getByLabelText('Percentage of'), 'silver_value');
    expect(prices(kada()).now).toBe('₹3,133');
    expect(category().queryByText(/Charge 2:/)).not.toBeInTheDocument();
  });

  it('previews rounding', async () => {
    open();
    await userEvent.selectOptions(settings().getByLabelText('Round prices to a step of'), '5000');
    expect(prices(kada()).now).toBe('₹3,200');
  });

  it('copies a real category without touching it, and a piece can use it', async () => {
    open();
    const copy = region('Silver categories (practice)');
    await userEvent.selectOptions(copy.getByLabelText('One of your categories'), 'real-1');
    await userEvent.click(copy.getByRole('button', { name: 'Copy into practice' }));
    expect(region('Hand-made').getByText(/Copied from your categories/)).toBeInTheDocument();
    await userEvent.selectOptions(kada().getByLabelText('Silver category'), kada().getByRole('option', { name: 'Hand-made' }));
    expect(prices(kada()).now).toBe('₹2,992');
    expect(kada().getByText('This piece is now priced from “Hand-made”, so this 24.1 g piece fell by ₹200.')).toBeInTheDocument();
    expect(region('Hand-made').queryByRole('button', { name: /Remove Hand-made/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(kada().getByLabelText('Silver category'), 'practice-category');
    await userEvent.click(region('Hand-made').getByRole('button', { name: 'Remove Hand-made from practice' }));
    expect(screen.queryByRole('region', { name: 'Hand-made' })).not.toBeInTheDocument();
    expect(real.ok && real.categories[0]!.ratePaisePerGram).toBe(12000);
  });

  it.each([
    [{ ok: true, categories: [] }, 'You have no categories to copy yet.'],
    [{ ok: false }, 'Your categories could not be loaded, so none can be copied. The rest of practice works.'],
  ] as const)('says when there is nothing to copy: %j', (answer, words) => {
    open({ real: answer as unknown as RealCategories });
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy into practice' })).not.toBeInTheDocument();
  });

  const saveOwn = () => userEvent.click(kada().getByRole('button', { name: 'Save my own price (practice)' }));
  const gstRate = (text: string) => retype(settings().getByLabelText('GST rate (%)'), text);
  const notice = () => kada().getByTestId('own-price-notice');

  it('says an own price is not saved only when the typed price differs', async () => {
    open();
    await ownPrice('3200');
    expect(notice()).toHaveTextContent('Your own price is not saved yet. The calculated price is ₹3,192.');
    await saveOwn();
    expect(kada().queryByTestId('own-price-notice')).not.toBeInTheDocument();
    await gstOn();
    expect(notice()).toHaveTextContent('Your own price ₹3,200 is saved without GST. Saving again makes it ₹3,296.');
    expect(notice()).not.toHaveTextContent('not saved');
    await ownPrice('3300');
    expect(notice()).toHaveTextContent('Your own price is not saved yet.');
  });

  it('words a saved own price truthfully when GST or rounding then changes', async () => {
    open();
    await gstOn();
    await ownPrice('3200');
    await saveOwn();
    await gstRate('5');
    expect(notice()).toHaveTextContent(
      'Your own price ₹3,200 is saved as ₹3,296 with GST. Saving again, with the new GST rate, makes it ₹3,360.',
    );
    await gstRate('3');
    // The rounding step never changes a typed price or the total after GST.
    await userEvent.selectOptions(settings().getByLabelText('Round prices to a step of'), '5000');
    expect(screen.queryByTestId('own-price-notice')).not.toBeInTheDocument();
    await gstRate('5');
    expect(notice()).toHaveTextContent('Saving again, with the new GST rate, makes it ₹3,360.');
    await gstOn();
    expect(notice()).toHaveTextContent(
      'Your own price ₹3,200 is saved as ₹3,296 with GST. Saving again without GST makes it ₹3,200.',
    );
  });

  it('says what the publish list leaves unticked, truthfully for piece rate', () => {
    open();
    expect(
      publishList().getByText(/Where you typed your own price in place of a calculated one, it is left unticked\. New piece rate prices are ticked\./),
    ).toBeInTheDocument();
    expect(publishList().queryByText(/Prices you typed yourself/)).not.toBeInTheDocument();
  });

  it('reset restores the samples and every box', async () => {
    open();
    await rate('110');
    await ownPrice('abc');
    await userEvent.click(screen.getByRole('button', { name: 'Reset to the samples' }));
    expect(prices(kada())).toEqual({ saved: '₹3,192', now: '₹3,192' });
    expect(category().getByLabelText('Silver rate per gram (rupees)')).toHaveValue('100');
    expect(kada().getByLabelText('Your own price (rupees, optional)')).toHaveValue('');
    expect(screen.queryByText(/A box above needs fixing/)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(PRACTICE_KEY)).toBeNull();
    expect(screen.getByText('Practice is back to the samples.')).toHaveFocus();
  });

  it('never sends a form', () => {
    const { container } = open();
    const forms = container.querySelectorAll('form');
    expect(forms.length).toBeGreaterThan(3);
    for (const form of forms) {
      expect(form).toHaveAttribute('method', 'post');
      expect(form).not.toHaveAttribute('action');
      let sent = true;
      act(() => {
        sent = fireEvent.submit(form);
      });
      expect(sent).toBe(false);
    }
  });

  it.each(['{oops', '{"rounding":null}'])('shows the samples with a warning for stored %j', (stored) => {
    window.localStorage.setItem(PRACTICE_KEY, stored);
    open();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read, so the samples are shown');
    expect(prices(kada()).now).toBe('₹3,192');
  });

  it('works when the device cannot keep anything', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    open();
    await rate('110');
    expect(prices(kada()).now).toBe('₹3,433');
    expect(screen.getByRole('alert')).toHaveTextContent('could not be kept on this device');
  });

  it('draws the same page as the server before reading the device', async () => {
    const data = samplePractice();
    data.categories[0]!.ratePaisePerGram = 11000;
    window.localStorage.setItem(PRACTICE_KEY, JSON.stringify(data));
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const element = <Playground role="owner" userId="me" real={real} />;
    const holder = document.createElement('div');
    holder.innerHTML = renderToString(element);
    expect(holder.textContent).toContain('PRACTICE');
    expect(read).not.toHaveBeenCalled();
    document.body.append(holder);
    const problems = vi.fn();
    const consoleError = vi.spyOn(console, 'error');
    const root = await act(() => Promise.resolve(hydrateRoot(holder, element, { onRecoverableError: problems })));
    expect(problems).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(holder.textContent).toContain('₹3,433');
    act(() => root.unmount());
    holder.remove();
  });
});

describe('the playground code', () => {
  const folder = __dirname;
  const sources = readdirSync(folder).filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'));

  it.each(sources)('%s has no way to send anything to the server', (file) => {
    const code = readFileSync(join(folder, file), 'utf8');
    expect(code).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|'use server'|\/actions'|useAdminAction|AdminForm\b|\baction=|from '[./]*server\/|next\/(navigation|link)/);
  });
});

describe('when a wrong box is pointed out', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it('does not complain about boxes of a new charge before the person reaches them', async () => {
    render(<Playground role="owner" userId="me" real={real} />);
    await userEvent.click(within(screen.getByRole('region', { name: 'Practice 92.5' })).getByRole('button', { name: 'Add a charge' }));
    await userEvent.type(screen.getAllByLabelText('Charge name')[2]!, 'Polish');
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(screen.queryByText(/Charge 3:/)).not.toBeInTheDocument();
    expect(screen.getByText(/A box above needs fixing/)).toBeInTheDocument();
    // Passing the choice by without choosing is pointed out.
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByText('Charge 3: choose how it is worked out.')).toBeInTheDocument();
  });

  it('points out a box that stays wrong while the person is still in it', async () => {
    render(<Playground role="owner" userId="me" real={real} />);
    const box = within(screen.getByRole('region', { name: 'Practice kada' })).getByLabelText('Weight (grams)');
    await userEvent.type(box, 'x');
    expect(box).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(box).toHaveAttribute('aria-invalid', 'true'), { timeout: 3000 });
  });
});
