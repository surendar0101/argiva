/**
 * One table for both sizes of screen: a phone draws each row as a card, with the same cells. The
 * roles are written out, because laying a table out as a grid can lose them. A few things sit in a
 * different place on each size; they are written twice and one copy is hidden from everyone.
 */
import { ProductLink } from '../nav';
import { indiaDate } from '@argiva/domain';
import type { MouseEvent } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { initials } from '../../../lib/initials';
import { formatRupees } from '../../../lib/rupees';
import type { ListRow } from '../../../server/admin/product-list';
import styles from './list.module.css';
import { changedWhen, missingWords, money, offerWords, shortDay, STAMP_WORDS, stampOf } from './words';

export interface Picking {
  ticks: ReadonlySet<string>;
  /** `range` for a Shift-click. */
  toggle: (id: string, range: boolean) => void;
  all: (on: boolean) => void;
}

const COLUMNS = ['Photo', 'Product', 'State', 'Price', 'Stock', 'Changed'];

/**
 * A tap anywhere on a row is a tap on its one link. The link is not stretched over the row, because
 * not every browser can place it against a table row, and then it would cover the whole table.
 */
function openFromRow(event: MouseEvent<HTMLTableRowElement>) {
  // The link handles its own clicks; and a click that ends a text selection opens nothing.
  if ((event.target as Element).closest('a, button, input, label') || window.getSelection()?.toString()) return;
  const link = event.currentTarget.querySelector('a');
  if (!link) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey) window.open(link.href, '_blank', 'noopener');
  else link.click();
}

function StampMark({ row }: { row: ListRow }) {
  const stamp = stampOf(row);
  return stamp ? (
    <span className={styles.stamp} data-s={stamp}>
      {STAMP_WORDS[stamp]}
    </span>
  ) : null;
}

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
      <span className={styles.wideOnly}>
        <StampMark row={row} />
      </span>
      {stamp === 'draft' ? <span className={styles.note}>{missingWords(row.missing)}</span> : null}
      {row.sentBack ? <span className={styles.note}>Sent back</span> : null}
      {row.waiting ? (
        <span className={styles.note}>
          {row.waitingPaise === null ? 'A price is' : <span className={styles.price}>{formatRupees(row.waitingPaise)}</span>} waiting for the Owner
        </span>
      ) : null}
      {/* A phone has no room for this beside the price. */}
      {row.offer ? (
        <span className={styles.phoneOnly}>
          <span className={styles.note}>{offerWords(row.offer, today)}</span>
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
      {offer ? (
        <span className={styles.wideOnly}>
          <span className={styles.note}>{offerWords(offer, today)}</span>
        </span>
      ) : null}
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
  picking,
}: {
  rows: ListRow[];
  now: Date;
  marked: string | undefined;
  onOpen: (id: string) => void;
  /** Set in select mode. */
  picking?: Picking | undefined;
}) {
  const today = indiaDate(now);
  return (
    <table className={styles.table} role="table" aria-label="Products" data-selecting={picking ? '' : undefined}>
      <thead role="rowgroup">
        <tr role="row">
          {picking ? (
            <th scope="col" role="columnheader" data-col="tick">
              <label className={styles.tick}>
                <input
                  type="checkbox"
                  aria-label="Tick all shown"
                  checked={rows.every((row) => picking.ticks.has(row.id))}
                  onChange={(event) => picking.all(event.target.checked)}
                />
              </label>
            </th>
          ) : null}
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
            onClick={openFromRow}
          >
            {picking ? (
              <td role="cell" data-col="tick">
                <label className={styles.tick}>
                  <input
                    type="checkbox"
                    aria-label={`Tick ${row.name}, ${row.code}`}
                    checked={picking.ticks.has(row.id)}
                    onChange={(event) => picking.toggle(row.id, (event.nativeEvent as globalThis.MouseEvent).shiftKey)}
                  />
                </label>
              </td>
            ) : null}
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
              <ProductLink
                className={styles.open}
                href={`/admin/products/${row.id}`}
                // Opened in another tab, this screen is not left, so there is nothing to keep.
                onClick={(event) => !(event.metaKey || event.ctrlKey || event.shiftKey) && onOpen(row.id)}
              >
                <span className={styles.name}>{row.name}</span>
                <LinkPending />
              </ProductLink>
              <span className={styles.meta}>
                <span className={styles.code}>{row.code}</span>
                <span className={styles.wideOnly}> · {row.categoryName}</span>
                <span className={styles.phoneOnly}>
                  <StampMark row={row} />
                </span>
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
