import styles from '../admin.module.css';

/** A list that could not be read. Nothing is shown in its place. */
export function Unavailable({ message }: { message: string }) {
  return (
    <p className={styles.error} role="alert">
      {message} Reload the page to try again.
    </p>
  );
}
