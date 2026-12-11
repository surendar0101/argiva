import { describe, expect, test } from 'vitest';
import { catalogProduct, option, photo } from '../../test/shop-fixtures';
import { cardProps } from './card-props';

describe('cardProps', () => {
  test('gives the price, and no weight or photo when there are none', () => {
    expect(cardProps(catalogProduct())).toEqual({ pricePaise: 250000, wasPaise: null, from: false });
  });

  test('keeps the normal price and "From", and turns centigrams into grams', () => {
    const props = cardProps(
      catalogProduct({
        price: { paise: 129000, wasPaise: 150000, from: true },
        options: [option({ weightCentigrams: 1250 })],
        weightCentigrams: 1250,
      }),
    );
    expect(props).toMatchObject({ pricePaise: 129000, wasPaise: 150000, from: true, weightGrams: 12.5 });
  });

  test('marks a sample photo, and says nothing for a real one', () => {
    expect(cardProps(catalogProduct({ photo: photo({ sample: true }) }))).toMatchObject({ sample: true });
    expect(cardProps(catalogProduct({ photo: photo({ sample: false }) }))).not.toHaveProperty('sample');
    expect(cardProps(catalogProduct())).not.toHaveProperty('sample');
  });

  test('has no price when nothing is priced', () => {
    expect(cardProps(catalogProduct({ price: null }))).toMatchObject({ pricePaise: null, wasPaise: null, from: false });
  });

  test('uses the first photo at the size the page loads', () => {
    expect(cardProps(catalogProduct({ photo: photo() })).image).toEqual({
      src: '/photos/p/a/1200.webp',
      srcSet: '/photos/p/a/400.webp 400w, /photos/p/a/1200.webp 1200w',
      sizes: '(min-width: 60rem) 25vw, 50vw',
      alt: 'A plain chain on a dark cloth',
      width: 1200,
      height: 1500,
    });
  });

  test('says sold out only when it is priced and nothing can be bought', () => {
    expect(cardProps(catalogProduct({ options: [option({ maxQuantity: 0 })] }))).toMatchObject({ soldOut: true });
    expect(cardProps(catalogProduct())).not.toHaveProperty('soldOut');
    expect(cardProps(catalogProduct({ price: null, options: [option({ pricePaise: null })] }))).not.toHaveProperty('soldOut');
  });

  test('offers the worn photo for a hover, at a middling size', () => {
    const worn = photo({
      src: '/photos/w/1200.webp',
      srcSet: '/photos/w/400.webp 400w, /photos/w/800.webp 800w, /photos/w/1200.webp 1200w',
      alt: 'Worn',
    });
    expect(cardProps(catalogProduct({ worn }))).toMatchObject({ hoverImage: { src: '/photos/w/800.webp', alt: 'Worn' } });
    expect(cardProps(catalogProduct())).not.toHaveProperty('hoverImage');
  });
});
