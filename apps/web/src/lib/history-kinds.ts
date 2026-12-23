/** The kinds of entry in the history, which actions belong to each, and who may see which. */
import type { AuditAction } from '../server/admin/audit';

export type HistoryKind = 'prices' | 'products' | 'stock' | 'staff' | 'sign_in';

export const KIND_LABELS: Record<HistoryKind, string> = {
  prices: 'Prices',
  products: 'Products',
  stock: 'Stock',
  staff: 'People',
  sign_in: 'Sign-ins',
};

/** Every audit action is in exactly one kind (the compiler checks the list is complete). */
export const ACTION_KIND: Record<AuditAction, HistoryKind> = {
  'sign_in.password': 'sign_in',
  'sign_in.password_failed': 'sign_in',
  'sign_in.google': 'sign_in',
  'sign_in.google_refused': 'sign_in',
  'code.verified': 'sign_in',
  'code.failed': 'sign_in',
  'password.changed': 'sign_in',
  'password.change_failed': 'sign_in',
  'staff.added': 'staff',
  'staff.role_changed': 'staff',
  'staff.deactivated': 'staff',
  'staff.reactivated': 'staff',
  'staff.password_reset': 'staff',
  'staff.authenticator_reset': 'staff',
  'owner_command.owner_created': 'staff',
  'owner_command.password_reset': 'staff',
  'owner_command.authenticator_reset': 'staff',
  'category.saved': 'prices',
  'template.saved': 'prices',
  'settings.saved': 'prices',
  'whatsapp.saved': 'prices',
  'list.saved': 'products',
  'product.saved': 'products',
  'product.copied': 'products',
  'product.archived': 'products',
  'product.restored': 'products',
  'product.published': 'products',
  'product.unpublished': 'products',
  'stock.sizes_saved': 'stock',
  'stock.quantity_changed': 'stock',
  'stock.pieces_added': 'stock',
  'stock.piece_changed': 'stock',
  'stock.settings_saved': 'stock',
  'photo.added': 'products',
  'photo.replaced': 'products',
  'photo.reordered': 'products',
  'photo.removed': 'products',
  'photo.alt_changed': 'products',
  'price.saved': 'prices',
  'offer.saved': 'prices',
  'offer.removed': 'prices',
  'change_request.created': 'prices',
  'change_request.superseded': 'prices',
  'change_request.approved': 'prices',
  'change_request.rejected': 'prices',
};

export const ALL_KINDS = Object.keys(KIND_LABELS) as HistoryKind[];

const MANAGER_KINDS: readonly HistoryKind[] = ['prices', 'products', 'stock'];

/** The kinds this role may read. Who signed in and who looks after the staff is for the Owner alone. */
export const kindsFor = (role: string): readonly HistoryKind[] =>
  role === 'owner' ? ALL_KINDS : role === 'manager' ? MANAGER_KINDS : [];

export const actionsOfKinds = (kinds: readonly HistoryKind[]): string[] =>
  Object.entries(ACTION_KIND)
    .filter(([, kind]) => kinds.includes(kind))
    .map(([action]) => action);

export const isKind = (value: unknown): value is HistoryKind => typeof value === 'string' && Object.hasOwn(KIND_LABELS, value);
