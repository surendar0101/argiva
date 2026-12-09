/** Publish or unpublish, as far as this role may. The server checks what publishing needs again. */
import { can, missingForPublishing } from '@argiva/domain';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { ActionButtons, type ActionButton, type FormAction } from './step-form';

export function PublishButtons({
  product,
  role,
  publish,
  unpublish,
}: {
  product: ProductView;
  role: string;
  publish: FormAction;
  unpublish: FormAction;
}) {
  if (!can(role, 'products.manage')) return <p className={styles.hint}>Only the Owner or a Manager can publish or unpublish.</p>;
  const fields = { id: product.id, expectedVersion: product.version };
  const published = product.state === 'published';
  const ready = missingForPublishing(product).length === 0;
  const buttons: ActionButton[] = published
    ? [{ label: 'Unpublish', action: unpublish, fields }]
    : ready
      ? [{ label: 'Publish', action: publish, fields }]
      : [];
  return (
    <>
      {buttons.length ? null : <p className={styles.hint}>The Publish button appears here when nothing is missing.</p>}
      <ActionButtons buttons={buttons} />
    </>
  );
}
