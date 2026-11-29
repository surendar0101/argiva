import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Admin screens are never indexed. The shop's header, footer and cart are not part of them. */
export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s | ARGIVA Admin' },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
