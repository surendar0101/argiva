'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Category } from '../../lib/catalog';
import { collectionShortName, leadFirst } from '../../lib/collection-copy';
import { useCart } from '../cart/cart-context';
import { SearchSlot } from './search-slot';
import { TapLink } from './tap-link';
import styles from './shop-header.module.css';

/** The bar swaps to the phone menu below this width (matches the CSS). */
const BAR_QUERY = '(min-width: 56.25rem)';

const INFO_LINKS = [
  { href: '/our-story', label: 'Our Story' },
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact' },
];

type HeaderCategory = Pick<Category, 'id' | 'name' | 'slug'>;

/** The bar has room for this many collections; the menu and footer list every one. */
const IN_BAR = 6;

interface ShopHeaderProps {
  categories: readonly HeaderCategory[];
  /** The owner's suggested search words. */
  suggestedSearches?: readonly string[];
  whatsappNumber?: string | null | undefined;
}

export function ShopHeader({ categories: all, suggestedSearches = [], whatsappNumber }: ShopHeaderProps) {
  const categories = leadFirst(all);
  const { totalCount, addedCount, openDrawer } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDialogElement>(null);
  const menuTitleId = useId();

  useEffect(() => {
    const dialog = menuRef.current;
    if (!menuOpen || !dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [menuOpen]);

  // A menu left open while the window widens would stay modal but hidden.
  useEffect(() => {
    if (!menuOpen || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(BAR_QUERY);
    const onChange = () => {
      if (query.matches) setMenuOpen(false);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);
  const bagName = `Your bag, ${totalCount} ${totalCount === 1 ? 'item' : 'items'}`;

  return (
    <>
      <header className={styles.bar}>
        <TapLink href="/" className={styles.wordmark}>
          ARGIVA
        </TapLink>
        <nav aria-label="Shop" className={styles.nav}>
          <ul className={styles.navList}>
            {categories.slice(0, IN_BAR).map((category) => (
              <li key={category.id}>
                <TapLink href={`/collections/${category.slug}`} className={styles.navLink}>
                  {collectionShortName(category.name)}
                </TapLink>
              </li>
            ))}
            <li className={styles.wide}>
              <TapLink href="/collections" className={styles.navLink}>
                All collections
              </TapLink>
            </li>
            <li className={styles.wide}>
              <TapLink href="/our-story" className={styles.navLink}>
                Our Story
              </TapLink>
            </li>
          </ul>
        </nav>
        <span className={styles.tools}>
          <SearchSlot suggested={suggestedSearches} collections={categories.map(({ slug, name }) => ({ slug, name }))} whatsappNumber={whatsappNumber} />
          <button type="button" className={styles.tool} aria-label={bagName} onClick={openDrawer}>
            {/* Keyed on the add count so each add restarts the swing; the saved bag loading never does. */}
            <svg
              key={addedCount}
              className={styles.bell}
              data-ringing={addedCount > 0 ? 'true' : undefined}
              viewBox="0 0 24 26"
              width="24"
              height="26"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="3.2" r="1.9" />
              <circle cx="12" cy="13.4" r="8.2" />
              <path d="M4.2 13h15.6M12 17.2v4.2" />
              <circle cx="12" cy="16.6" r="1.1" fill="currentColor" />
            </svg>
            <b className={styles.count} hidden={totalCount === 0} aria-hidden="true">
              {totalCount}
            </b>
          </button>
          <button type="button" className={`${styles.tool} ${styles.menuButton}`} aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
            Menu
          </button>
        </span>
      </header>

      {menuOpen && (
        // The click handler only serves pointer users on the backdrop; Escape and the close button serve keyboards.
        <dialog
          ref={menuRef}
          className={styles.menu}
          aria-labelledby={menuTitleId}
          onCancel={(event) => {
            event.preventDefault();
            closeMenu();
          }}
          onClose={(event) => {
            if (!event.currentTarget.open) closeMenu();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeMenu();
          }}
        >
          <div className={styles.menuHead}>
            <h2 id={menuTitleId} className={styles.menuTitle}>
              Menu
            </h2>
            <button type="button" className={styles.menuClose} onClick={closeMenu} aria-label="Close menu">
              ×
            </button>
          </div>
          <nav aria-label="Shop menu">
            <ul className={styles.menuList}>
              {categories.map((category) => (
                <li key={category.id}>
                  <TapLink href={`/collections/${category.slug}`} className={styles.menuLink} onClick={closeMenu}>
                    {collectionShortName(category.name)}
                  </TapLink>
                </li>
              ))}
              <li>
                <TapLink href="/shop" className={styles.menuLink} onClick={closeMenu}>
                  All silver
                </TapLink>
              </li>
              <li>
                <TapLink href="/collections" className={styles.menuLink} onClick={closeMenu}>
                  All collections
                </TapLink>
              </li>
            </ul>
            <ul className={`${styles.menuList} ${styles.menuInfo}`}>
              {INFO_LINKS.map((link) => (
                <li key={link.href}>
                  <TapLink href={link.href} className={styles.menuLink} onClick={closeMenu}>
                    {link.label}
                  </TapLink>
                </li>
              ))}
            </ul>
          </nav>
        </dialog>
      )}
    </>
  );
}
