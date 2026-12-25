import { ProductLink } from '../../../../modules/products/nav';

export function Gone() {
  return (
    <>
      <p>This practice product is not here any more.</p>
      <p>
        <ProductLink href="/admin/products">Back to products</ProductLink>
      </p>
    </>
  );
}
