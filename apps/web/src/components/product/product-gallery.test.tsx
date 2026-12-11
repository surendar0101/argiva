import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { photo } from '../../../test/shop-fixtures';
import { ProductGallery } from './product-gallery';

afterEach(cleanup);

describe('ProductGallery', () => {
  test('shows every photo, the first loading at once and the rest when needed', () => {
    render(
      <ProductGallery
        name="Plain Chain"
        photos={[photo({ alt: 'Front' }), photo({ alt: 'Worn', src: '/photos/p/b/1200.webp' }), photo({ alt: 'Detail', src: '/photos/p/c/1200.webp' })]}
      />,
    );
    const images = screen.getAllByRole('img');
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
    expect(screen.getByRole('img', { name: 'Stand-in' }).closest('figure')).toHaveTextContent('Sample');
    expect(screen.getByRole('img', { name: 'Real' }).closest('figure')).not.toHaveTextContent('Sample');
  });
});
