import { notFound } from 'next/navigation';

/** Unknown admin addresses get the admin's own "not found", not the shop's. */
export default function MissingAdminPage() {
  notFound();
}
