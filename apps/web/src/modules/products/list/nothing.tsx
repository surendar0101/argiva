/** Why there is nothing, and the way on. */
import { ProductLink } from '../nav';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { ListChip, ListSort } from '../../../server/admin/product-list';
import styles from './list.module.css';
import { addressOf, filterCount, withoutFilters, type ListView } from './query';

/** A whole product or piece code, such as ANK-0012 or ANK-0012-3. */
const CODE = /^[a-z]{2,5}(-\d{1,6}){1,2}$/i;

export function Nothing({
  view,
  counted,
  canEdit,
  remembered,
  offline,
  reason,
  go,
  record,
}: {
  view: ListView;
  /** The counts of this very search; undefined until they arrive, null if they never will. */
  counted: Partial<Record<ListChip, number>> | null | undefined;
  canEdit: boolean;
  remembered: ListSort | undefined;
  offline: boolean;
  /** The id of the words that say why things are turned off. */
  reason: string;
  go: (view: ListView) => void;
  record: (view: ListView) => void;
}) {
  const { q, chip } = view;
  const filtered = filterCount(view) > 0;
  const off = offline ? { 'aria-disabled': true, 'aria-describedby': reason } : {};
  const button = (words: string, next: ListView) => (
    <button type="button" className={styles.button} {...off} onClick={() => !offline && go(next)}>
      {words}
    </button>
  );

  if (q) {
    // Without the counts it is not known whether an archived product matches, so neither is offered.
    const archived = offline || chip === 'archived' ? 0 : (counted?.archived ?? 0);
    const nobody = !offline && !filtered && CODE.test(q) && counted != null && !counted.all && !counted.archived;
    const shown: ListView = { ...view, chip: 'archived' };
    return (
      <div className={styles.empty}>
        <p>{nobody ? `No product with code ${q.toUpperCase()}.` : `Nothing matches “${q}”.`}</p>
        {archived ? (
          <p>
            {archived} archived {archived === 1 ? 'product matches.' : 'products match.'}{' '}
            <ProductLink className={styles.link} href={addressOf(shown, remembered)} replace scroll={false} data-list-request="" onClick={() => record(shown)}>
              {archived === 1 ? 'Show it.' : 'Show them.'}<LinkPending />
            </ProductLink>
          </p>
        ) : null}
        <div className={styles.actions}>
          {button('Clear search', { ...view, q: '' })}
          {nobody && canEdit ? (
            <ProductLink className={styles.primary} href={`/admin/products/new?code=${encodeURIComponent(q.toUpperCase())}`}>
              Add it
              <LinkPending />
            </ProductLink>
          ) : null}
        </div>
      </div>
    );
  }
  if (filtered || chip !== 'all') {
    return (
      <div className={styles.empty}>
        <p>Nothing matches.</p>
        {button('Clear filters', { ...withoutFilters(view), q: '', chip: 'all' })}
      </div>
    );
  }
  return (
    <div className={styles.empty}>
      <p>No products yet.</p>
      {canEdit ? (
        <ProductLink className={styles.primary} href="/admin/products/new">
          Add product
          <LinkPending />
        </ProductLink>
      ) : null}
    </div>
  );
}
