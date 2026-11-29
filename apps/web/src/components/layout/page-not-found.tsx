import Link from 'next/link';
import styles from './page-not-found.module.css';

export function PageNotFound() {
  return (
    <main className={styles.page}>
      <title>404: This page could not be found.</title>
      <h1>404</h1>
      <p>This page could not be found.</p>
      <p>
        <Link href="/">Go to the home page</Link>
      </p>
    </main>
  );
}
