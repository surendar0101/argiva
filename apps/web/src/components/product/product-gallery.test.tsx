import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { photo } from '../../../test/shop-fixtures';
import { ProductGallery } from './product-gallery';

const preload = vi.hoisted(() => vi.fn());
vi.mock('react-dom', async (importOriginal) => ({ ...(await importOriginal<typeof import('react-dom')>()), preload }));

afterEach(() => {
  cleanup();
  preload.mockClear();
});

const openDialog = () => waitFor(() => expect(document.querySelector('dialog')).toHaveAttribute('open'), { timeout: 5000 });

describe('ProductGallery', () => {
  test('shows every photo, the first loading at once and the rest when needed', () => {
    render(
      <ProductGallery
        name="Plain Chain"
        photos={[photo({ alt: 'Front' }), photo({ alt: 'Worn', src: '/photos/p/b/1200.webp' }), photo({ alt: 'Detail', src: '/photos/p/c/1200.webp' })]}
      />,
    );
    const images = within(screen.getByRole('region', { name: 'Plain Chain photos' })).getAllByRole('img');
    expect(images.map((image) => image.getAttribute('alt'))).toEqual(['Front', 'Worn', 'Detail']);
    expect(images[0]).toHaveAttribute('loading', 'eager');
    expect(images[1]).toHaveAttribute('loading', 'lazy');
    expect(images[2]).toHaveAttribute('loading', 'lazy');
    expect(images[0]).toHaveAttribute('srcset', expect.stringContaining('400w'));
    expect(images[0]).toHaveAttribute('width', '1200');
    expect(images[0]).toHaveAttribute('height', '1500');
  });

  test('says "Photograph coming soon" when there are none', () => {
    render(<ProductGallery name="Plain Chain" photos={[]} />);
    expect(screen.getByRole('img', { name: 'Plain Chain photograph coming soon' })).toHaveTextContent('Photograph coming soon');
  });

  test('marks a sample photo with the word Sample, and only that one', () => {
    render(<ProductGallery name="Plain Chain" photos={[photo({ sample: true, alt: 'Stand-in' }), photo({ alt: 'Real', src: '/x.webp' })]} />);
    expect(screen.getAllByText('Sample')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Stand-in' }).closest('li')).toHaveTextContent('Sample');
    expect(screen.getByRole('img', { name: 'Real' }).closest('li')).not.toHaveTextContent('Sample');
  });

  test('uses a fallback alt when the stored one is empty', () => {
    render(<ProductGallery name="Plain Chain" photos={[photo({ alt: '' }), photo({ alt: '', src: '/x.webp' })]} />);
    const strip = screen.getByRole('region', { name: 'Plain Chain photos' });
    expect(within(strip).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual([
      'Plain Chain, photo 1 of 2',
      'Plain Chain, photo 2 of 2',
    ]);
  });

  test('counter reads "1 of 3" and follows scrolling (strip scroll position)', () => {
    render(<ProductGallery name="Plain Chain" photos={[photo(), photo({ src: '/b.webp' }), photo({ src: '/c.webp' })]} />);
    const counter = screen.getByText('1 of 3');
    expect(counter).toHaveAttribute('aria-live', 'off');
    const strip = screen.getByRole('list');
    Object.defineProperty(strip, 'clientWidth', { value: 390, configurable: true });
    Object.defineProperty(strip, 'scrollLeft', { value: 780, configurable: true });
    fireEvent.scroll(strip);
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
  });

  test('no counter with one photo', () => {
    render(<ProductGallery name="Plain Chain" photos={[photo()]} />);
    expect(screen.queryByText(/ of /)).toBeNull();
  });

  test('placeholder keeps the 4:5 shape and says Photograph coming soon', () => {
    render(<ProductGallery name="Plain Chain" photos={[]} />);
    expect(screen.queryByText(/ of /)).toBeNull();
    expect(screen.getByRole('img', { name: 'Plain Chain photograph coming soon' })).toBeInTheDocument();
  });

  test('every image has width, height and alt without "image of"', () => {
    render(<ProductGallery name="Plain Chain" photos={[photo({ alt: '' }), photo({ alt: 'Worn', src: '/b.webp' })]} />);
    for (const image of within(screen.getByRole('region', { name: 'Plain Chain photos' })).getAllByRole('img')) {
      expect(image).toHaveAttribute('width');
      expect(image).toHaveAttribute('height');
      expect(image.getAttribute('alt')).toMatch(/\S/);
      expect(image.getAttribute('alt')).not.toMatch(/image of/i);
    }
  });
});

describe('ProductGallery zoom', () => {
  const photos = () => [
    photo({ alt: 'Front', srcSet: '/photos/p/a/400.webp 400w, /photos/p/a/2000.webp 2000w' }),
    photo({ alt: 'Worn', src: '/b.webp', srcSet: '/b/400.webp 400w, /b/2000.webp 2000w' }),
  ];

  test('each photo is a button named "Zoom {alt}" that opens the dialog with the big copy', async () => {
    render(<ProductGallery name="Plain Chain" photos={photos()} />);
    const button = screen.getByRole('button', { name: 'Zoom Worn' });
    fireEvent.click(button);
    await openDialog();
    const dialog = document.querySelector('dialog')!;
    expect(within(dialog).getByRole('img', { name: 'Worn' })).toHaveAttribute('src', '/b/2000.webp');
  });

  test('Close closes it and focus returns to the photo button', async () => {
    render(<ProductGallery name="Plain Chain" photos={photos()} />);
    const button = screen.getByRole('button', { name: 'Zoom Front' });
    button.focus();
    fireEvent.click(button);
    await openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.querySelector('dialog')).not.toHaveAttribute('open');
    expect(button).toHaveFocus();
  });

  test('Escape closes it and returns focus', async () => {
    render(<ProductGallery name="Plain Chain" photos={photos()} />);
    const button = screen.getByRole('button', { name: 'Zoom Front' });
    fireEvent.click(button);
    await openDialog();
    act(() => {
      document.querySelector('dialog')!.close();
    });
    expect(button).toHaveFocus();
  });

  test('arrow keys step between photos', async () => {
    render(<ProductGallery name="Plain Chain" photos={photos()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom Front' }));
    await openDialog();
    const dialog = document.querySelector('dialog')!;
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(within(dialog).getByRole('img', { name: 'Worn' })).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    expect(within(dialog).getByRole('img', { name: 'Front' })).toBeInTheDocument();
  });

  test('thumbnail buttons scroll the strip to that photo', () => {
    render(<ProductGallery name="Plain Chain" photos={photos()} />);
    const strip = screen.getByRole('list');
    Object.defineProperty(strip, 'clientWidth', { value: 400, configurable: true });
    const calls: unknown[] = [];
    strip.scrollTo = (arg: unknown) => calls.push(arg) 
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 2 of 2' }));
    expect(calls[0]).toMatchObject({ left: 400 });
  });
});

describe('ProductGallery speed', () => {
  const three = () => [
    photo({ alt: 'Front', srcSet: '/p/a/400.webp 400w, /p/a/1200.webp 1200w, /p/a/2000.webp 2000w' }),
    photo({ alt: 'Worn', src: '/b.webp' }),
    photo({ alt: 'Detail', src: '/c.webp' }),
  ];
  const images = () => within(screen.getByRole('region', { name: 'Plain Chain photos' })).getAllByRole('img');

  test('the first photo is high priority with the page sizes and every stored width', () => {
    render(<ProductGallery name="Plain Chain" photos={three()} />);
    const first = images()[0]!;
    expect(first).toHaveAttribute('fetchpriority', 'high');
    expect(first).toHaveAttribute('sizes', '(min-width: 60rem) 50vw, 100vw');
    const srcset = first.getAttribute('srcset')!;
    for (const width of ['400w', '1200w', '2000w']) expect(srcset).toContain(width);
  });

  test('later photos are lazy, decoded off the main thread and not high priority', () => {
    render(<ProductGallery name="Plain Chain" photos={three()} />);
    for (const image of images().slice(1)) {
      expect(image).toHaveAttribute('loading', 'lazy');
      expect(image).toHaveAttribute('decoding', 'async');
      expect(image).not.toHaveAttribute('fetchpriority');
    }
  });

  test('every photo and the placeholder keep their shape', () => {
    const { unmount } = render(<ProductGallery name="Plain Chain" photos={three()} />);
    for (const image of images()) {
      expect(Number(image.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(image.getAttribute('height'))).toBeGreaterThan(0);
    }
    unmount();
    const css = readFileSync('src/components/product/product-gallery.module.css', 'utf8');
    // Square on a phone, so the summary fits above the buy bar; 4:5 on a computer.
    expect(css).toMatch(/\.placeholder\s*{[^}]*aspect-ratio:\s*1;/);
    expect(css).toMatch(/\.slide\s*{[^}]*aspect-ratio:\s*1;/);
    expect(css).toMatch(/@media \(min-width: 60rem\)\s*{\s*\.placeholder,\s*\.slide\s*{[^}]*aspect-ratio:\s*4\s*\/\s*5/);
  });

  test('the first photo is preloaded with its sizes, once', () => {
    render(<ProductGallery name="Plain Chain" photos={three()} />);
    expect(preload).toHaveBeenCalledTimes(1);
    expect(preload).toHaveBeenCalledWith(three()[0]!.src, {
      as: 'image',
      imageSrcSet: three()[0]!.srcSet,
      imageSizes: '(min-width: 60rem) 50vw, 100vw',
      fetchPriority: 'high',
    });
  });

  test('nothing is preloaded when there are no photos', () => {
    render(<ProductGallery name="Plain Chain" photos={[]} />);
    expect(preload).not.toHaveBeenCalled();
  });

  test('the zoom dialog does not exist until the first tap, and its code is loaded on demand', async () => {
    render(<ProductGallery name="Plain Chain" photos={three()} />);
    expect(document.querySelector('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom Front' }));
    await openDialog();
    const source = readFileSync('src/components/product/product-gallery.tsx', 'utf8');
    expect(source).not.toMatch(/import\s*{[^}]*PhotoZoom[^}]*}\s*from/);
    expect(source).toMatch(/dynamic\(/);
    expect(source).toMatch(/import\('\.\/photo-zoom'\)/);
  });
});
