import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FramePage, { metadata as frameMetadata } from './frame/page';
import BandPage, { metadata as bandMetadata } from './page';

const open = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => vi.fn());
vi.mock('../../../../../server/admin/open-admin', () => ({ openAdminPage: open }));
vi.mock('../../../../../server/admin/preview', () => ({ getPreviewPage: read }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const viewer = { id: 'u1', role: 'manager' };
const props = (waiting?: string) => ({ params: Promise.resolve({ id: 'abc' }), searchParams: Promise.resolve(waiting ? { waiting } : {}) });

beforeEach(() => {
  open.mockReset().mockResolvedValue({ allowed: true, viewer });
  read.mockReset().mockResolvedValue({ ok: true });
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
    expect(screen.getByText('You cannot open this page')).toBeTruthy();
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
    expect(read).toHaveBeenCalledWith(viewer, 'abc', { waiting: true });
    cleanup();
    const other = render(await BandPage(props('yes')));
    expect(other.container.querySelector('iframe')!.getAttribute('src')).toBe('/admin/preview/products/abc/frame');
    expect(read).toHaveBeenLastCalledWith(viewer, 'abc', { waiting: false });
  });
});
