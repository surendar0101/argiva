import { getConfig } from '@argiva/config';
import { changeMode } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import { LinkPending } from '../../../../components/admin/frame/waiting';
import { Refused } from '../../../../components/admin/refused';
import { RealPrices } from '../../../../modules/prices/real';
import type { PricesContent, PricesPart } from '../../../../modules/prices/screen';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { listPieceRatePrices } from '../../../../server/admin/price-review';
import { listShopCategories } from '../../../../server/admin/product-reads';
import type { Viewer } from '../../../../server/auth/guard';

export const metadata = { title: 'Prices' };

type Query = { tab?: string | string[] };

export default async function PricesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const page = await openAdminPage('products.price');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { id, role } = page.viewer;
  const { tab } = await searchParams;
  const part: PricesPart = tab === 'many' || tab === 'offers' ? tab : 'rate';

  return (
    <>
      <PageHeader title="Prices" />
      <p>
        {changeMode(role) === 'apply'
          ? 'Prices you publish here apply at once.'
          : 'Prices you publish here are sent to the Owner for approval. Nothing changes until the Owner approves them.'}
      </p>
      <p>
        <Link href="/admin/playground?tab=products&view=prices">Try it in Practice<LinkPending /></Link>: practise these screens on made-up products
        first. It changes nothing real.
      </p>
      <RealPrices viewer={{ id, role }} content={await contentFor(part, page.viewer)} />
    </>
  );
}

/** Only the categories some row uses, so no choice leads to an empty list. */
const used = <T extends { id: string; name: string }>(all: T[], ids: (string | null)[]) =>
  all.filter((item) => ids.includes(item.id)).map(({ id, name }) => ({ id, name }));

async function contentFor(part: PricesPart, viewer: Viewer): Promise<PricesContent> {
  if (part === 'offers') return { part };
  if (part === 'many') {
    const [prices, shop] = await Promise.all([listPieceRatePrices(viewer), listShopCategories(viewer)]);
    if (!prices.ok) return { part, problem: prices.message };
    if (!shop.ok) return { part, problem: shop.message };
    const { rows, rounding, gst } = prices;
    return { part, list: { rows, rounding, gst, shopCategories: used(shop.categories, rows.map((row) => row.shopCategoryId)) } };
  }
  const shop = await listShopCategories(viewer);
  if (!shop.ok) return { part, problem: shop.message };
  // The rate change reads the rates and the review itself, through its desk.
  return { part, shopCategories: shop.categories.map(({ id, name }) => ({ id, name })), lookId: getConfig().shopLookId };
}
