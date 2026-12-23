import Link from 'next/link';
import styles from '../../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../../components/admin/frame/waiting';
import { openProduct } from '../../../../../../components/admin/products/open-product';
import { ProductShell } from '../../../../../../components/admin/products/product-shell';
import { SizesStep } from '../../../../../../components/admin/products/sizes-step';
import { listLists } from '../../../../../../server/admin/lists';
import { addPiecesAction, movePieceAction, savePieceWeightAction, saveSizesAction, setQuantityAction } from '../../actions';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Sizes and pieces' };

const ACTIONS = {
  saveSizes: saveSizesAction,
  setQuantity: setQuantityAction,
  addPieces: addPiecesAction,
  movePiece: movePieceAction,
  saveWeight: savePieceWeightAction,
};

export default async function SizesPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const opened = await openProduct(viewer, params);
  if (!opened.ok) return opened.screen;
  const { product } = opened;
  const lists = await listLists(viewer);

  return (
    <ProductShell viewer={viewer} product={product} step="sizes">
      <SizesStep
        product={product}
        role={viewer.role}
        lists={lists}
        actions={ACTIONS}
        next={
          <p className={styles.links}>
            <Link href={`/admin/products/${product.id}/price`}>Next: price<LinkPending /></Link>
          </p>
        }
      />
    </ProductShell>
  );
}
