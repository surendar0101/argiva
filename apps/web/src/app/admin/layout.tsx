import '@argiva/design-tokens/admin.css';
import '@fontsource-variable/martian-mono/wdth.css';
import '@fontsource-variable/schibsted-grotesk/wght.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminLook } from '../../components/admin/frame/admin-look';

/** Admin screens are never indexed. The shop's header, footer and cart are not part of them. */
export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s | ARGIVA Admin' },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminLook>{children}</AdminLook>;
}
