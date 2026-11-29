import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Viewer } from '../../server/auth/guard';
import styles from './admin.module.css';
import { ROLE_LABELS } from './roles';
import { sectionsFor, type AdminSectionId } from './sections';
import { SignOutButton } from './sign-out-button';

/** A signed-in admin screen: menu down the side on a computer, along the bottom on a phone. */
export function AdminShell({
  viewer,
  current,
  title,
  quiet,
  children,
}: {
  /** Null for a signed-in person with no admin access: no menu. */
  viewer: Viewer | null;
  current?: AdminSectionId;
  title: string;
  /** No links fetched in advance, for a page that must send nothing once it has loaded. */
  quiet?: boolean;
  children?: ReactNode;
}) {
  const sections = viewer ? sectionsFor(viewer.role) : [];
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#admin-page">
        Skip to the page
      </a>
      <header className={styles.top}>
        <p className={styles.brand}>
          ARGIVA Silvers <span>Admin</span>
        </p>
        {viewer ? (
          <p className={styles.who}>
            <span>{viewer.name}</span>
            <span>{ROLE_LABELS[viewer.role]}</span>
          </p>
        ) : null}
        <SignOutButton />
      </header>
      {sections.length > 0 ? (
        <nav className={styles.menu} aria-label="Admin menu">
          <ul>
            {sections.map((section) => (
              <li key={section.id}>
                <Link
                  href={section.href}
                  prefetch={quiet ? false : null}
                  aria-current={section.id === current ? 'page' : undefined}
                >
                  {section.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <main id="admin-page" className={styles.page} tabIndex={-1}>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
