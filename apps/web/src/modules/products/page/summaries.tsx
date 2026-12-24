/**
 * Photos, sizes and stock, and price: what there is, with a link to the step page that changes it,
 * until those move onto this page.
 */
import Link from 'next/link';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { ProductChoices } from '../../../components/admin/products/choices';
import type { ProductDesk } from '../desk';
import { money } from '../list/words';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { Section, Why } from './section';
import { PiecesChoice } from './setup';

const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

function StepLink({ product, step, children }: { product: PageProduct; step: string; children: string }) {
  return (
    <p className={styles.stepLink}>
      <Link href={`/admin/products/${product.id}/${step}`} className={styles.button}>
        {children}
        <LinkPending />
      </Link>
    </p>
  );
}

export function PhotosSummary({ product, mayChange }: { product: PageProduct; mayChange: boolean }) {
  return (
    <Section name="photos" title="Photos">
      <p>{product.photoCount ? count(product.photoCount, 'photo') : 'No photos yet.'}</p>
      <StepLink product={product} step="photos">
        {mayChange ? 'Add or change photos' : 'See photos'}
      </StepLink>
    </Section>
  );
}

export function SizesSummary({
  desk,
  product,
  choices,
  openedPiece,
  mayChangeSetup,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  openedPiece: string | undefined;
  mayChangeSetup: boolean;
}) {
  const piece = product.pieces.find((one) => one.id === openedPiece);
  const words =
    product.tracking === 'piece'
      ? product.pieces.length
        ? `${count(product.pieces.length, 'piece')}, ${product.availablePieces} available.`
        : 'No pieces yet.'
      : product.sizeCount
        ? `${count(product.sizeCount, 'size')}, ${product.quantity} in stock.`
        : 'No sizes yet.';
  return (
    <Section name="sizes" title="Sizes and stock">
      {mayChangeSetup ? (
        <PiecesChoice
          desk={desk}
          product={product}
          choices={choices}
          help={
            <Why about="Are the pieces different?">
              Choose “Each one is different” when every item has its own weight, code and price. It locks once there is a piece, stock or a
              price.
            </Why>
          }
        />
      ) : null}
      <p>{words}</p>
      {piece ? <p className={styles.opened}>You opened piece {piece.code}.</p> : null}
      <StepLink product={product} step="sizes">
        Change sizes and stock
      </StepLink>
    </Section>
  );
}

export function PriceSummary({ product }: { product: PageProduct }) {
  const { prices } = product;
  return (
    <Section name="price" title="Price">
      {prices ? (
        <>
          <p className={styles.price}>{prices.range ? money(prices.range) : 'No price yet.'}</p>
          {prices.waiting ? (
            <p className={styles.waiting}>{prices.waiting === 1 ? '1 price is' : `${prices.waiting} prices are`} waiting for the Owner.</p>
          ) : null}
          <StepLink product={product} step="price">
            Set prices
          </StepLink>
        </>
      ) : (
        <p>Price is set by the Owner or a Manager.</p>
      )}
    </Section>
  );
}

export function PublishSummary({ product }: { product: PageProduct }) {
  return (
    <Section name="publish" title="Check and publish">
      <p>{product.state === 'published' ? 'This product is live.' : 'See what is missing before it goes into the shop.'}</p>
      <StepLink product={product} step="check">
        Check and publish
      </StepLink>
    </Section>
  );
}
