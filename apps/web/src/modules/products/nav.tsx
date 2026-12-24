'use client';

/**
 * How the product screens move between pages. The real ones use the router and `Link`. Practice gives
 * its own, so that no address it shows leads to a real product and nothing is asked of the server.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, type ComponentProps, type MouseEvent } from 'react';

export interface ProductNav {
  /** The address to show on a link that leads to the real `address`. */
  href: (address: string) => string;
  /** Goes where the real `address` would. */
  go: (address: string, options?: { replace?: boolean }) => void;
}

const Nav = createContext<ProductNav | null>(null);
export const ProductNavProvider = Nav.Provider;

/** Null on the real screens. */
export const useProductNav = () => useContext(Nav);

type LinkProps = Omit<ComponentProps<typeof Link>, 'href'> & { href: string };

export function ProductLink({ href, replace, scroll, prefetch, onClick, ...rest }: LinkProps) {
  const nav = useContext(Nav);
  if (!nav) return <Link {...({ ...rest, href, replace, scroll, prefetch, onClick } as ComponentProps<typeof Link>)} />;
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Opened somewhere else, the browser does it.
    if (event.defaultPrevented || event.button !== 0 || (rest.target && rest.target !== '_self')) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    nav.go(href, { replace: Boolean(replace) });
  };
  return <a {...rest} href={nav.href(href)} onClick={click} />;
}

export function useProductRouter() {
  const router = useRouter();
  const nav = useContext(Nav);
  return useMemo(
    () =>
      nav
        ? {
            push: (to: string) => nav.go(to),
            replace: (to: string) => nav.go(to, { replace: true }),
            // Practice is drawn from the device as it is: there is nothing to read again.
            refresh: () => {},
          }
        : router,
    [nav, router],
  );
}

/** Words that say something was saved: in practice they start with "Practice:", once. */
export function useSaidWords() {
  const practice = useContext(Nav) !== null;
  return useCallback((words: string) => (practice && words && !words.startsWith('Practice:') ? `Practice: ${words}` : words), [practice]);
}
