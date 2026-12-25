import Link from 'next/link';
import { PageHeader } from '../../../components/admin/frame/page-header';
import { LinkPending } from '../../../components/admin/frame/waiting';

export default function SignedInNotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <p>
        <Link href="/admin">Go to the admin<LinkPending /></Link>
      </p>
    </>
  );
}
