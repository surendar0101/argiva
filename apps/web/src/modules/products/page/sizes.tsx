/** Sizes and stock: how it is counted, the size table, and for one-off pieces the piece table. */
import type { ProductChoices } from '../../../components/admin/products/choices';
import type { ProductDesk } from '../desk';
import type { PageProduct } from './page-product';
import { PieceTable } from './piece-table';
import { Section, Why } from './section';
import { PiecesChoice } from './setup';
import { SizeTable } from './size-table';

export function SizesSection({
  desk,
  product,
  choices,
  openedPiece,
  editable,
  suggested,
  uploadsOn,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  openedPiece: string | undefined;
  editable: boolean;
  suggested: Record<string, number>;
  uploadsOn: boolean;
}) {
  return (
    <Section name="sizes" title="Sizes and stock">
      {editable ? (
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
      <SizeTable desk={desk} product={product} choices={choices} editable={editable} suggested={suggested} />
      {product.tracking === 'piece' ? <PieceTable desk={desk} product={product} editable={editable} openedPiece={openedPiece} uploadsOn={uploadsOn} /> : null}
    </Section>
  );
}
