import Link from 'next/link';
import type { Viewer } from '../../server/auth/guard';
import { AdminShell } from './admin-shell';

export function Refused({ viewer }: { viewer: Viewer | null }) {
  return (
    <AdminShell viewer={viewer} title="You cannot open this page">
      <p>Your role does not include this page. Ask the Owner if you need it.</p>
      {viewer ? (
        <p>
          <Link href="/admin">Go to Home</Link>
        </p>
      ) : null}
    </AdminShell>
  );
}
