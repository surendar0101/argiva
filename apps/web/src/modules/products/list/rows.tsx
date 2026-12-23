/**
 * One table for both sizes of screen: a phone draws each row as a card, with the same cells. The
 * roles are written out, because laying a table out as a grid can lose them.
 */
import { indiaDate } from '@argiva/domain';
import Link from 'next/link';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { formatRupees } from '../../../lib/rupees';
import type { ListRow } from '../../../server/admin/product-list';
import styles from './list.module.css';
import { changedWhen, initials, missingWords, money, offerWords, shortDay, STAMP_WORDS, stampOf } from './words';

const COLUMNS = ['Photo', 'Product', 'State', 'Price', 'Stock', 'Changed'];

function State({ row, today }: { row: ListRow; today: string }) {
  if (row.state === 'archived') {
    return (
      <span className={styles.note}>
        Archived {shortDay(indiaDate(row.changedAt), today)}
        {row.changedBy ? ` by ${row.changedBy}` : ''}
      </span>
    );
  }
  const stamp = stampOf(row);
  return (
    <>
      {stamp ? (
        <span className={styles.stamp} data-s={stamp}>
          {STAMP_WORDS[stamp]}
        </span>
      ) : null}
      {stamp === 'draft' ? <span className={styles.note}>{missingWords(row.missing)}</span> : null}
      {row.sentBack ? <span className={styles.note}>Sent back</span> : null}
      {row.waiting ? (
        <span className={styles.note}>
          {row.waitingPaise === null ? 'A price is' : <span className={styles.price}>{formatRupees(row.waitingPaise)}</span>} waiting for the Owner
        </span>
      ) : null}
    </>
  );
}

function Price({ row, today }: { row: ListRow; today: string }) {
  const { price, offer } = row;
  if (!price) return <span className={styles.note}>No price</span>;
  const running = offer?.running;
  const single = price.fromPaise === price.toPaise;
  return (
    <>
      <span className={styles.price}>{money(running ? offer : price)}</span>
      {running && single && offer.fromPaise !== price.fromPaise ? (
        <>
          {' '}
          <span className="argiva-visually-hidden">was </span>
          <s className={styles.note}>{money(price)}</s>
        </>
      ) : null}
      {offer ? <span className={styles.note}>{offerWords(offer, today)}</span> : null}
    </>
  );
}

function Stock({ stock }: { stock: ListRow['stock'] }) {
  const { count, pieces, low } = stock;
  // Low stock is a word as well as a colour.
  const tone = low ? styles.low : undefined;
  if (pieces) {
    return (
      <span className={tone}>
        {count} {count === 1 ? 'piece' : 'pieces'}
        {low ? ', low' : ''}
      </span>
    );
  }
  return (
    <span className={tone}>
      <span className={styles.phoneOnly}>{low ? `${count} left` : `${count} pcs`}</span>
      <span className={styles.wideOnly}>{low ? `${count} low` : count}</span>
    </span>
  );
}

export function ProductRows({
  rows,
  now,
  marked,
  onOpen,
}: {
  rows: ListRow[];
  now: Date;
  marked: string | undefined;
  onOpen: (id: string) => void;
}) {
  const today = indiaDate(now);
  return (
    <table className={styles.table} role="table" aria-label="Products">
      <thead role="rowgroup">
        <tr role="row">
          {COLUMNS.map((column) => (
            <th key={column} scope="col" role="columnheader" data-col={column.toLowerCase()}>
              {column === 'Photo' ? <span className="argiva-visually-hidden">{column}</span> : column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => (
          <tr
            key={row.id}
            role="row"
            data-marked={row.id === marked ? '' : undefined}
            data-archived={row.state === 'archived' ? '' : undefined}
          >
            <td role="cell" data-col="photo">
              {row.photo ? (
                // The staff-only route already serves a small size; Next's optimiser could not sign in to it.
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.thumb} src={row.photo.src} width={row.photo.width} height={row.photo.height} alt="" loading="lazy" />
              ) : (
                <span className={`${styles.thumb} ${styles.noPhoto}`}>No photo</span>
              )}
            </td>
            <td role="cell" data-col="product">
              <Link className={styles.open} href={`/admin/products/${row.id}`} onClick={() => onOpen(row.id)}>
                <span className={styles.name}>{row.name}</span>
                <LinkPending />
              </Link>
              <span className={styles.meta}>
                <span className={styles.code}>{row.code}</span> · {row.categoryName}
                {row.id === marked ? <span className="argiva-visually-hidden">, last opened</span> : null}
              </span>
            </td>
            <td role="cell" data-col="state">
              <State row={row} today={today} />
            </td>
            <td role="cell" data-col="price">
              <Price row={row} today={today} />
            </td>
            <td role="cell" data-col="stock">
              <Stock stock={row.stock} />
            </td>
            <td role="cell" data-col="changed">
              {changedWhen(row.changedAt, now)}
              {row.changedBy ? (
                <>
                  {' '}
                  <abbr className={styles.by} title={row.changedBy}>
                    {initials(row.changedBy)}
                  </abbr>
                </>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
