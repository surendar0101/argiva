import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { photo } from '../../../test/shop-fixtures';
import { ProductGallery } from './product-gallery';

// A file of its own, so the zoom module has not been loaded by an earlier test.
const zoomLoaded = vi.hoisted(() => vi.fn());
vi.mock('./photo-zoom', async (importOriginal) => {
  zoomLoaded();
  return importOriginal();
});

afterEach(cleanup);

test('the zoom code is fetched when a photo button gets focus, before any tap', async () => {
  render(<ProductGallery name="Plain Chain" photos={[photo({ alt: 'Front' }), photo({ alt: 'Worn', src: '/b.webp' })]} />);
  expect(zoomLoaded).not.toHaveBeenCalled();
  fireEvent.focus(screen.getByRole('button', { name: 'Zoom Front' }));
  await waitFor(() => expect(zoomLoaded).toHaveBeenCalled(), { timeout: 5000 });
  expect(document.querySelector('dialog')).toBeNull();
});
