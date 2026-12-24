/**
 * Check and publish: a link to the step page that does it, until it moves onto this page.
 */
import Link from 'next/link';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { Section } from './section';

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
