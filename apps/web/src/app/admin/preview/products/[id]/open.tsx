import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Viewer } from '../../../../../server/auth/guard';
import { getPreviewPage, type PreviewPage } from '../../../../../server/admin/preview';

export interface PreviewProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ waiting?: string | string[]; view?: string | string[] }>;
}

/** The read both preview addresses share, once the page has checked the person. */
export async function openPreview(
  viewer: Viewer,
  { params, searchParams }: PreviewProps,
): Promise<
  { ok: false; screen: ReactNode } | { ok: true; id: string; waiting: boolean; view: 'page' | 'list'; preview: PreviewPage }
> {
  const [{ id }, asked] = await Promise.all([params, searchParams]);
  const waiting = asked.waiting === '1';
  const result = await getPreviewPage(viewer, id, { waiting });
  if (result.ok) return { ok: true, id, waiting, view: asked.view === 'list' ? 'list' : 'page', preview: result };
  if (result.reason === 'not_found') notFound();
  return { ok: false, screen: <p role="alert">{result.message}</p> };
}
