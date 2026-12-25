/** Copy, and archive or restore, as far as this role may: for the real screen and practice. */
import { can } from '@argiva/domain';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { ActionButtons, type ActionButton, type FormAction } from './step-form';

export function ProductActionButtons({
  product,
  role,
  copy,
  archive,
  restore,
}: {
  product: Pick<ProductView, 'id' | 'version' | 'state'>;
  role: string;
  copy: FormAction;
  archive: FormAction;
  restore: FormAction;
}) {
  const target = { id: product.id, expectedVersion: product.version };
  const buttons: ActionButton[] = [];
  if (can(role, 'products.edit')) buttons.push({ label: 'Copy this product', action: copy, fields: target, once: true });
  if (can(role, 'products.manage')) {
    buttons.push(
      product.state === 'archived'
        ? { label: 'Bring back as a draft', action: restore, fields: target }
        : { label: 'Archive', action: archive, fields: target },
    );
  }
  return (
    <>
      <p className={styles.hint}>
        A copy is a new draft with the same details, sizes and charges, without prices, stock, pieces or photos. Archiving hides the product and keeps
        it; nothing is deleted.
      </p>
      <ActionButtons buttons={buttons} />
    </>
  );
}
