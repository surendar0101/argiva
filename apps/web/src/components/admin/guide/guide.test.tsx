import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuideData } from '../../../server/admin/guide';
import { markTried, markTriedProducts } from '../playground/practice-store';
import { GuidePanel } from './guide-panel';
import { ShowGuide } from './show-guide';
import { guideSteps } from './steps';

const data = (role: GuideData['role'], over: Partial<GuideData> = {}): GuideData => ({
  role,
  dismissed: false,
  categoryDone: role === 'catalog_editor' ? null : false,
  roundingDone: role === 'owner' ? false : null,
  productDone: false,
  photoDone: false,
  publishDone: role === 'catalog_editor' ? null : false,
  ...over,
});

describe('the steps for each role', () => {
  it.each([
    [
      'owner',
      [
        'Create a silver category',
        'Set rounding',
        'Try the playground',
        'Try products in the playground',
        'Add your first product',
        'Change prices after a rate change',
        'Add photos to a product',
        'Publish a product',
      ],
    ],
    [
      'manager',
      [
        'Ask for a silver category',
        'Try the playground',
        'Try products in the playground',
        'Add your first product',
        'Change prices after a rate change',
        'Add photos to a product',
        'Publish a product',
      ],
    ],
    ['catalog_editor', ['Try the playground', 'Try products in the playground', 'Add your first product', 'Add photos to a product']],
  ] as const)('%s sees only what the role allows', (role, titles) => {
    expect(guideSteps(data(role)).map((step) => step.title)).toEqual(titles);
  });

  it('links each step to a screen the role can open', () => {
    const products = ['/admin/playground?tab=products', '/admin/products/new', '/admin/prices', '/admin/products', '/admin/products'];
    expect(guideSteps(data('owner')).map((step) => step.href)).toEqual(['/admin/categories/new', '/admin/settings', '/admin/playground', ...products]);
    expect(guideSteps(data('manager')).map((step) => step.href)).toEqual(['/admin/categories/new', '/admin/playground', ...products]);
  });

  it('takes ticks from the data, leaving the playground to the device', () => {
    expect(guideSteps(data('owner', { categoryDone: true, productDone: true, photoDone: true })).map((step) => step.done)).toEqual([
      true,
      false,
      'device',
      'device-products',
      true,
      'device-products',
      true,
      false,
    ]);
  });

  it('explains the three steps and points to the playground for trying them', () => {
    const step = guideSteps(data('manager')).find((one) => one.id === 'change-prices')!;
    expect(step.text).toMatch(/review/i);
    expect(step.text).toMatch(/Owner/);
    expect(step.text).toMatch(/playground/);
    expect(step.linkLabel).toBe('Open Prices');
  });

  it('tells each role only what it can do with a product', () => {
    const text = (role: GuideData['role']) => guideSteps(data(role)).find((step) => step.id === 'first-product')!.text;
    expect(text('owner')).toMatch(/set its price/);
    expect(text('manager')).toMatch(/price.*Owner/);
    expect(text('catalog_editor')).toMatch(/Owner or a Manager sets the price/);
  });

  it('never gives a role a step it may not do, whatever the data says', () => {
    const steps = guideSteps({ role: 'catalog_editor', dismissed: false, categoryDone: true, roundingDone: true, productDone: true, photoDone: true, publishDone: true });
    expect(steps).toHaveLength(4);
    expect(steps.map((step) => step.id)).not.toContain('publish');
  });

  it('tells editors photos are for drafts and Owner and Managers that they publish', () => {
    const text = (role: GuideData['role'], id: string) => guideSteps(data(role)).find((step) => step.id === id)!.text;
    expect(text('catalog_editor', 'photos')).toMatch(/draft.*only the Owner or a Manager can change them/);
    expect(text('manager', 'photos')).toMatch(/private until the product is published/);
    expect(text('owner', 'publish')).toMatch(/nothing is missing.*appears in the shop/);
  });
});

const action = () => vi.fn().mockResolvedValue({ status: 'success', message: 'Done.' });

describe('the guide on Home', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  const panel = (over: Partial<Parameters<typeof GuidePanel>[0]> = {}) => (
    <GuidePanel userId="me" dismissed={false} steps={guideSteps(data('owner', { categoryDone: true }))} skip={action()} show={action()} {...over} />
  );
  const items = () => within(screen.getByRole('list', { name: 'Getting started steps' })).getAllByRole('listitem');

  it('says in words which steps are done', () => {
    render(panel());
    expect(screen.getByRole('heading', { level: 2, name: 'Getting started' })).toBeInTheDocument();
    expect(screen.getByText('1 of 8 steps done.')).toBeInTheDocument();
    expect(items()[0]).toHaveTextContent(/Done.*Create a silver category/);
    expect(items()[1]).toHaveTextContent(/To do.*Set rounding/);
    expect(items()[2]).toHaveTextContent(/To do.*Try the playground.*this device/);
  });

  it('ticks the playground only for this person, from this device', () => {
    markTried(window.localStorage, 'someone-else');
    render(panel());
    expect(items()[2]).toHaveTextContent('To do');
    cleanup();
    markTried(window.localStorage, 'me');
    render(panel());
    expect(items()[2]).toHaveTextContent('Done');
    expect(screen.getByText('2 of 8 steps done.')).toBeInTheDocument();
  });

  it('ticks trying products separately from trying prices', () => {
    markTriedProducts(window.localStorage, 'me');
    render(panel());
    expect(items()[2]).toHaveTextContent('To do');
    expect(items()[3]).toHaveTextContent(/Done.*Try products in the playground/);
  });

  it('says when all are done', () => {
    markTried(window.localStorage, 'me');
    markTriedProducts(window.localStorage, 'me');
    render(panel({ steps: guideSteps(data('catalog_editor', { productDone: true, photoDone: true })) }));
    expect(screen.getByText('All steps are done.')).toBeInTheDocument();
  });

  it('can be skipped, and the answer is announced and focused', async () => {
    const skip = action();
    const view = render(panel({ skip }));
    await userEvent.click(screen.getByRole('button', { name: 'Skip the guide' }));
    await waitFor(() => expect(skip).toHaveBeenCalled());
    view.rerender(panel({ skip, dismissed: true }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('Done.');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show the getting-started guide' })).toBeInTheDocument();
  });

  it('can be shown again', async () => {
    const show = action();
    render(panel({ dismissed: true, show }));
    await userEvent.click(screen.getByRole('button', { name: 'Show the getting-started guide' }));
    await waitFor(() => expect(show).toHaveBeenCalled());
  });

  it('shows a refusal', async () => {
    const skip = vi.fn().mockResolvedValue({ status: 'error', message: 'Something went wrong.' });
    render(panel({ skip }));
    await userEvent.click(screen.getByRole('button', { name: 'Skip the guide' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
  });

  it('can be replayed from Help, with a way to Home', async () => {
    const show = action();
    render(<ShowGuide show={show} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show the getting-started guide again' }));
    expect(await screen.findByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/admin');
    expect(show).toHaveBeenCalled();
  });
});
