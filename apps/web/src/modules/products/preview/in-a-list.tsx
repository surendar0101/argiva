/** The product as a tile, the way a collection's page shows it, beside live pieces of its collection. */
import listing from '../../../components/catalog/listing.module.css';
import { ProductTile } from '../../../components/shop/product-tile';
import type { CatalogProduct } from '../../../lib/catalog';

const NEIGHBOURS = 3;

export function InAList({ product, related, collectionName }: { product: CatalogProduct; related: CatalogProduct[]; collectionName: string }) {
  return (
    <main className={listing.page}>
      <header className={listing.head}>
        <h1>{collectionName}</h1>
      </header>
      <ul className={listing.grid}>
        {[product, ...related.slice(0, NEIGHBOURS)].map((one) => (
          <li key={one.id}>
            <ProductTile product={one} eager titleAs="h2" />
          </li>
        ))}
      </ul>
    </main>
  );
}
