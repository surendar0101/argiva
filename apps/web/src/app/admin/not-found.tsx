import Link from 'next/link';
import styles from '../../components/admin/admin.module.css';

export default function AdminNotFound() {
  return (
    <main className={styles.step}>
      <h1>Page not found</h1>
      <p>
        <Link href="/admin">Go to the admin</Link>
      </p>
    </main>
  );
}
