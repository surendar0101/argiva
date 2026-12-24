import { can } from '@argiva/domain';
import { Button } from '@argiva/ui';
import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../components/admin/frame/waiting';
import { ProductThumbnail } from '../../../../components/admin/products/thumbnail';
import { Unavailable } from '../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../components/admin/refused';
import { STATE_LABELS, TRACKING_LABELS, STATE_TONES } from '../../../../lib/product-labels';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { listProducts, type ProductFilter } from '../../../../server/admin/product-reads';

export const metadata = { title: 'Products' };

const FILTERS: [ProductFilter | undefined, string][] = [
  [undefined, 'All'],
  ['draft', 'Draft'],
  ['published', 'Published'],
  ['waiting_price', 'Waiting for a price'],
  ['low_stock', 'Low stock'],
  ['archived', 'Archived'],
];

type Query = { search?: string | string[]; filter?: string | string[] };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const query = await searchParams;
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 80) : '';
  const filter = FILTERS.find(([value]) => value === query.filter)?.[0];
  const result = await listProducts(page.viewer, { ...(search ? { search } : {}), ...(filter ? { filter } : {}) });
  const addressFor = (value: ProductFilter | undefined) => {
    const params = new URLSearchParams({ ...(search ? { search } : {}), ...(value ? { filter: value } : {}) }).toString();
    return `/admin/products${params ? `?${params}` : ''}`;
  };

  return (
    <>
      <PageHeader title="Products" />
      <p>Everything you sell. A new product is a draft. Shoppers see a product once it is published.</p>
      {can(page.viewer.role, 'products.edit') ? (
        <p className={styles.links}>
          <Link href="/admin/products/new">Add a product<LinkPending /></Link>
        </p>
      ) : null}
      <form className={styles.roleForm} method="get" role="search">
        <div className={styles.field}>
          <label htmlFor="product-search">Search by name or code</label>
          <input id="product-search" className={styles.input} type="search" name="search" maxLength={80} defaultValue={search} />
        </div>
        {filter ? <input type="hidden" name="filter" value={filter} /> : null}
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <nav aria-label="Show">
        <ul className={`${styles.links} ${styles.plainList}`}>
          {FILTERS.map(([value, label]) => (
            <li key={label}>
              <Link href={addressFor(value)} aria-current={value === filter ? 'true' : undefined}>
                {value === filter ? <strong>{label}</strong> : label}
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : result.products.length === 0 ? (
        <p>{search || filter ? 'No products match.' : 'No products yet.'}</p>
      ) : (
        <ul className={styles.people}>
          {result.products.map((product) => (
            <li key={product.id} className={styles.card} aria-labelledby={`product-${product.id}`}>
              <ProductThumbnail photo={product.photo} />
              <h2 id={`product-${product.id}`} className={styles.cardTitle}>
                <Link className={styles.cardLink} href={`/admin/products/${product.id}`}>
                  {product.name}
                  <LinkPending />
                </Link>
              </h2>
              <ul className={styles.facts}>
                <li>{product.code}</li>
                <li>{product.categoryName}</li>
                <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
                <li>{TRACKING_LABELS[product.tracking]}</li>
                {product.waitingPrice ? <li data-tone="needs">Waiting for a price</li> : null}
                {product.lowStock ? <li data-tone="needs">Low stock</li> : null}
                {product.onOffer ? <li>On offer</li> : null}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
