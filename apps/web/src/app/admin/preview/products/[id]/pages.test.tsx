import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FrameError from './frame/error';
import FrameNotFound from './frame/not-found';
import FramePage, { metadata as frameMetadata } from './frame/page';
import BandPage, { metadata as bandMetadata } from './page';

const open = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => vi.fn());
vi.mock('../../../../../server/admin/open-admin', () => ({ openAdminPage: open }));
vi.mock('../../../../../server/admin/preview', () => ({ getPreviewPage: read }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/preview/products/abc/frame',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const view = vi.hoisted(() => vi.fn());
vi.mock('@argiva/config', () => ({ getConfig: () => ({ shopLookId: 'chandni' }) }));
vi.mock('../../../../../lib/catalog', () => ({ getCategories: () => Promise.resolve([{ id: 'c1', name: 'Anklets', slug: 'anklets' }]) }));
vi.mock('../../../../../server/shop-settings', () => ({ getWhatsapp: () => Promise.resolve(null) }));
vi.mock('../../../../../components/layout/site-footer', () => ({ SiteFooter: () => <footer /> }));
vi.mock('../../../../../components/product/product-page-view', () => ({
  ProductPageView: (props: { children?: React.ReactNode }) => {
    view(props);
    return <main>{props.children}</main>;
  },
}));

const viewer = { id: 'u1', role: 'manager' };
const props = (waiting?: string) => ({ params: Promise.resolve({ id: 'abc' }), searchParams: Promise.resolve(waiting ? { waiting } : {}) });

beforeEach(() => {
  open.mockReset().mockResolvedValue({ allowed: true, viewer });
  read.mockReset().mockResolvedValue({
    ok: true,
    product: { name: 'Kada', category: { name: 'Anklets' } },
    related: [],
    state: 'draft',
    customersSee: false,
    missing: [],
    blockers: [],
    hasWaiting: true,
    samplesLeftOut: false,
  });
  view.mockReset();
});
afterEach(cleanup);

describe.each([
  ['the band page', BandPage, bandMetadata],
  ['the inner frame', FramePage, frameMetadata],
])('%s', (_name, Page, metadata) => {
  it('says nothing about the product to search engines or share cards', () => {
    expect(metadata).toMatchObject({
      title: { absolute: 'Preview' },
      description: null,
      robots: { index: false, follow: false },
      alternates: { canonical: null },
      openGraph: null,
      twitter: null,
    });
  });

  it('asks for the right to see products before reading anything', async () => {
    open.mockRejectedValue(new Error('REDIRECT /admin/sign-in'));
    await expect(Page(props())).rejects.toThrow('REDIRECT');
    expect(open).toHaveBeenCalledWith('products.view');
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses a role without it', async () => {
    open.mockResolvedValue({ allowed: false, viewer: null });
    render(await Page(props()));
    expect(screen.getByText(Page === BandPage ? 'You cannot open this page' : 'You do not have permission to do this.')).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });

  it('says not found for a product that is not there', async () => {
    read.mockResolvedValue({ ok: false, reason: 'not_found', message: 'gone' });
    await expect(Page(props())).rejects.toThrow('NOT_FOUND');
  });
});

describe('the band page', () => {
  it('holds the inner address in a frame with a name, passing on only a real ask for waiting prices', async () => {
    const { container } = render(await BandPage(props('1')));
    const frame = container.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('/admin/preview/products/abc/frame?waiting=1');
    expect(frame.title).toBe('The shop page in this preview');
    // No new windows, forms or moving the band page; scripts and this site's own pictures still work.
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(read).toHaveBeenCalledWith(viewer, 'abc', { waiting: true });
    cleanup();
    const other = render(await BandPage(props('yes')));
    expect(other.container.querySelector('iframe')!.getAttribute('src')).toBe('/admin/preview/products/abc/frame');
    expect(read).toHaveBeenLastCalledWith(viewer, 'abc', { waiting: false });
  });
});

describe('the inner frame', () => {
  it('draws the real shop header and product page inside the preview provider, with no details for search engines', async () => {
    const { container } = render(await FramePage(props('1')));
    expect(read).toHaveBeenCalledWith(viewer, 'abc', { waiting: true });
    expect(view).toHaveBeenCalledWith(expect.objectContaining({ product: expect.objectContaining({ name: 'Kada' }) as unknown, related: [], whatsappNumber: null }));
    expect(view.mock.calls[0]![0]).not.toHaveProperty('children');
    expect(container.querySelector('script[type="application/ld+json"]')).toBeNull();
    // The shop's own header, turned off by the provider around it.
    fireEvent.click(screen.getByRole('button', { name: /bag/i }));
    expect(screen.getByRole('status').textContent).toBe('Links are off in a preview.');
  });

  it('passes a plain request on as one', async () => {
    render(await FramePage(props()));
    expect(read).toHaveBeenCalledWith(viewer, 'abc', { waiting: false });
  });
});

// Inside the frame a link would open the admin there. The band page around it carries the way out.
describe('the screens of the inner frame that are not the shop page', () => {
  const plain = () => {
    expect(screen.queryAllByRole('link')).toEqual([]);
    expect(document.querySelector('a, [data-admin-mode]')).toBeNull();
  };

  it('are words alone for a refusal', async () => {
    open.mockResolvedValue({ allowed: false, viewer });
    render(await FramePage(props()));
    expect(screen.getByRole('alert').textContent).toBe('You do not have permission to do this.');
    plain();
    cleanup();
    open.mockResolvedValue({ allowed: true, viewer });
    read.mockResolvedValue({ ok: false, reason: 'forbidden', message: 'Your role does not allow this.' });
    render(await FramePage(props()));
    expect(screen.getByRole('alert').textContent).toBe('Your role does not allow this.');
    plain();
  });

  it('are words alone for a product that is not there, or a read that failed', () => {
    render(<FrameNotFound />);
    expect(screen.getByRole('alert').textContent).toBe('This product can’t be found.');
    expect(screen.queryByRole('button')).toBeNull();
    plain();
    cleanup();
    const retry = vi.fn();
    render(<FrameError retry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    plain();
  });
});
