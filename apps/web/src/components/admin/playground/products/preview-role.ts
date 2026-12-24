import type { AdminRole } from '@argiva/domain';
import { ROLE_LABELS } from './role-panel';
import type { TryAs } from './types';

/**
 * The role the practice preview is drawn for: the one being tried, from its address, if Practice
 * offers it. It shows practice data only; who may open the page is decided by the real role.
 */
export const previewRole = (asked: string | string[] | undefined, signedIn: AdminRole): TryAs =>
  typeof asked === 'string' && Object.hasOwn(ROLE_LABELS, asked) ? (asked as TryAs) : signedIn;
