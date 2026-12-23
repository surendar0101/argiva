import { mayEditDetails } from '@argiva/domain';
import Link from 'next/link';
import styles from '../../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../../components/admin/frame/waiting';
import { openProduct } from '../../../../../../components/admin/products/open-product';
import { PhotosScreen } from '../../../../../../components/admin/products/photos-screen';
import { ProductShell } from '../../../../../../components/admin/products/product-shell';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';
import { photoStorage } from '../../../../../../server/storage';
import {
  cancelPhotoUploadAction,
  finishPhotoUploadAction,
  removePhotoAction,
  reorderPhotosAction,
  requestPhotoUploadAction,
  savePhotoAltAction,
} from '../../photo-actions';

export const metadata = { title: 'Photos' };

export default async function PhotosPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const opened = await openProduct(viewer, params);
  if (!opened.ok) return opened.screen;
  const { id, version, state, tracking, photos, pieces } = opened.product;

  return (
    <ProductShell viewer={viewer} product={opened.product} step="photos">
      <PhotosScreen
        product={{ id, version, state, tracking, photos, pieces }}
        editable={mayEditDetails(viewer.role, state)}
        uploadsOn={photoStorage() !== null}
        request={requestPhotoUploadAction}
        finish={finishPhotoUploadAction}
        cancel={cancelPhotoUploadAction}
        reorder={reorderPhotosAction}
        remove={removePhotoAction}
        saveAlt={savePhotoAltAction}
        next={
          <p className={styles.links}>
            <Link href={`/admin/products/${id}/sizes`}>Next: sizes and pieces<LinkPending /></Link>
          </p>
        }
      />
    </ProductShell>
  );
}
