/**
 * Photos, and check and publish: what there is, with a link to the step page that changes it,
 * until those move onto this page.
 */
import Link from 'next/link';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { Section } from './section';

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
