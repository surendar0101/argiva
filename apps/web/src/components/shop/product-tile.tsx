import { generateCompositionLabel, quickAdd } from '@argiva/domain';
import { ProductCard } from '@argiva/ui';
import { cardProps } from '../../lib/card-props';
import type { CatalogProduct } from '../../lib/catalog';
import { thumbSrc } from '../../lib/shop-photos';
import { TapLink } from '../layout/tap-link';
import { QuickAdd } from './quick-add';

const finishLabel = (finish: CatalogProduct['finish']) =>
  finish === 'rose_gold' ? 'Rose Gold' : finish === 'oxidised' ? 'Oxidised' : 'Plain';

/**
 * A product on a collection or search page: an arched tile, the name as the one link, a + that
 * adds it to the bag, the silver and weight, and the price. Safe in server and browser components.
 */
export function ProductTile({
  product,
  eager,
  titleAs,
}: {
  product: CatalogProduct;
  eager?: boolean;
  titleAs?: 'h2' | 'h3';
}) {
  const props = cardProps(product);
  const addable = quickAdd(product.options).kind !== 'none';
  return (
    <ProductCard
      href={`/products/${product.slug}`}
      name={product.name}
      {...props}
      eager={eager}
      titleAs={titleAs}
      finish={finishLabel(product.finish)}
      purity={{
        label: generateCompositionLabel({
          purity: product.purity,
          purityVerified: product.purityVerified,
          finish: product.finish,
        }),
        tone: product.purity === '92.5' && product.purityVerified ? 'sterling' : 'alloy',
      }}
      link={TapLink}
      labelAsText
      keepActionRoom
      action={
        addable ? (
          <QuickAdd
            product={{
              slug: product.slug,
              name: product.name,
              imageUrl: product.photo ? thumbSrc(product.photo) : '',
              options: product.options,
            }}
          />
        ) : undefined
      }
    />
  );
}
