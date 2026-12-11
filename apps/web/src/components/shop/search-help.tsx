import Link from 'next/link';
import { collectionShortName } from '../../lib/collection-copy';
import { AskOnWhatsapp, GENERAL_QUESTION } from './ask-on-whatsapp';
import styles from './search-help.module.css';

interface SearchHelpProps {
  query: string;
  collections: readonly { slug: string; name: string }[];
  whatsappNumber: string | null | undefined;
  /** Called when one of the collection links is followed. */
  onChoose?: () => void;
}

/** What a search with no result offers, in the panel and on the search page: the collections, and WhatsApp when it is on. */
export function NothingFound({ query, collections, whatsappNumber, onChoose }: SearchHelpProps) {
  return (
    <div className={styles.help}>
      <h2 className={styles.title}>Nothing found for “{query}”.</h2>
      {collections.length > 0 ? (
        <ul className={styles.chips} aria-label="Collections">
          {collections.map((collection) => (
            <li key={collection.slug}>
              <Link href={`/collections/${collection.slug}`} className={styles.chip} {...(onChoose ? { onClick: onChoose } : {})} data-result="">
                {collectionShortName(collection.name)}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <AskOnWhatsapp number={whatsappNumber} message={GENERAL_QUESTION} className={styles.whatsapp} />
    </div>
  );
}
