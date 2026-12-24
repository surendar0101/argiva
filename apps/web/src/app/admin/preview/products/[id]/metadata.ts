import type { Metadata } from 'next';

/** A preview's page names no product, anywhere: no description, canonical address or share card. */
export const previewMetadata: Metadata = {
  title: { absolute: 'Preview' },
  description: null,
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
  twitter: null,
};
