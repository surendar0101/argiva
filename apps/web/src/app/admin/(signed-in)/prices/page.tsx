import { changeMode } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../components/admin/frame/waiting';
import { Unavailable } from '../../../../components/admin/pricing/unavailable';
import { BulkTable } from '../../../../components/admin/prices/bulk-table';
import { ReviewTable } from '../../../../components/admin/prices/review-table';
import { Refused } from '../../../../components/admin/refused';
import { listCategories } from '../../../../server/admin/categories';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { listPieceRatePrices, listPriceReview } from '../../../../server/admin/price-review';
import { listShopCategories } from '../../../../server/admin/product-reads';
import { publishPricesAction } from './actions';

export const metadata = { title: 'Prices' };

type Query = { tab?: string | string[] };

const TABS = [
  ['review', 'Review', '/admin/prices'],
  ['many', 'Change many', '/admin/prices?tab=many'],
] as const;

export default async function PricesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const page = await openAdminPage('products.price');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const tab = (await searchParams).tab === 'many' ? 'many' : 'review';
  // Only the Owner and a Manager reach this page; the Owner's prices apply at once.
  const mode = changeMode(viewer.role) === 'apply' ? 'apply' : 'request';

  return (
    <>
      <PageHeader title="Prices" />
      <p>
        {mode === 'apply'
          ? 'Prices you publish here apply at once.'
          : 'Prices you publish here are sent to the Owner for approval. Nothing changes until the Owner approves them.'}
      </p>
      <p>
        <Link href="/admin/playground?tab=products&view=prices">Try it in Practice<LinkPending /></Link>: practise these screens on made-up products
        first. It changes nothing real.
      </p>
      <nav aria-label="Price screens">
        <ul className={`${styles.links} ${styles.plainList}`}>
          {TABS.map(([id, label, href]) => (
            <li key={id}>
              <Link href={href} aria-current={id === tab ? 'page' : undefined}>
                {id === tab ? <strong>{label}</strong> : label}
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'many' ? await changeMany(mode, viewer) : await review(mode, viewer)}
    </>
  );
}

type Viewer = Parameters<typeof listPriceReview>[0];

/** Only the categories some row uses, so no choice leads to an empty list. */
const used = <T extends { id: string }>(all: T[], ids: (string | null)[]) => all.filter((item) => ids.includes(item.id));

async function review(mode: 'apply' | 'request', viewer: Viewer) {
  const [list, shop, silver] = await Promise.all([listPriceReview(viewer), listShopCategories(viewer), listCategories(viewer)]);
  if (!list.ok) return <Unavailable message={list.message} />;
  if (!shop.ok) return <Unavailable message={shop.message} />;
  if (!silver.ok) return <Unavailable message={silver.message} />;
  const { rows, gst } = list;
  return (
    <>
      <p>
        Saving a rate, charge, rounding or GST does not change any price. The prices that no longer match are listed here. Tick the
        ones to publish.
      </p>
      <ReviewTable
        rows={rows}
        action={publishPricesAction}
        shopCategories={used(shop.categories, rows.map((row) => row.shopCategoryId))}
        silverCategories={used(silver.categories, rows.map((row) => row.silverCategoryId))}
        gstOn={gst.enabled}
        mode={mode}
      />
    </>
  );
}

async function changeMany(mode: 'apply' | 'request', viewer: Viewer) {
  const [prices, shop] = await Promise.all([listPieceRatePrices(viewer), listShopCategories(viewer)]);
  if (!prices.ok) return <Unavailable message={prices.message} />;
  if (!shop.ok) return <Unavailable message={shop.message} />;
  return (
    <>
      <p>Raise or lower many piece-rate prices together, or type a new price into a row.</p>
      <BulkTable
        rows={prices.rows}
        action={publishPricesAction}
        shopCategories={used(shop.categories, prices.rows.map((row) => row.shopCategoryId))}
        rounding={prices.rounding}
        gst={prices.gst}
        mode={mode}
      />
    </>
  );
}
