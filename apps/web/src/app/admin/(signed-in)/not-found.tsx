import Link from 'next/link';
import { PageHeader } from '../../../components/admin/frame/page-header';

export default function SignedInNotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <p>
        <Link href="/admin">Go to the admin</Link>
      </p>
    </>
  );
}
