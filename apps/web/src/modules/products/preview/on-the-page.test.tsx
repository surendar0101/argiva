import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { product as view } from '../../../components/admin/products/fixtures';
import { setup, type } from '../page/test-page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/admin/products/p1',
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('is on the product page, goes where the desk says, and waits for the words still saving', async () => {
  const tab = { closed: false, location: { href: 'about:blank', replace: vi.fn() }, document: { title: '', body: { textContent: '' } }, focus: vi.fn(), close: vi.fn() };
  vi.stubGlobal('open', vi.fn(() => tab));
  const page = setup();
  await page.settle();
  type('Name', 'Kada, new');
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0]!);
    await page.clock.settle();
  });
  expect(tab.location.replace).not.toHaveBeenCalled();
  await page.answer();
  expect(tab.location.replace).toHaveBeenCalledWith(`/preview-of/${view.id}`);
});
