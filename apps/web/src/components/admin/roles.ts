import type { AdminRole } from '@argiva/domain';

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  catalog_editor: 'Catalog Editor',
};

export const ROLE_OPTIONS = Object.entries(ROLE_LABELS) as [AdminRole, string][];
