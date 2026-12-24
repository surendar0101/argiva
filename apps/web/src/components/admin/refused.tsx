import Link from 'next/link';
import type { Viewer } from '../../server/auth/guard';
import { PageHeader } from './frame/page-header';
import { LinkPending } from './frame/waiting';

export function Refused({ viewer }: { viewer: Viewer | null }) {
  return (
    <>
      <PageHeader title="You cannot open this page" />
      <p>Your role does not include this page. Ask the Owner if you need it.</p>
      {viewer ? (
        <p>
          <Link href="/admin">Go to Today<LinkPending /></Link>
        </p>
      ) : null}
    </>
  );
}
