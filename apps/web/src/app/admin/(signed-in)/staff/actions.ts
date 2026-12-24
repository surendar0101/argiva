'use server';

import type { AdminRole } from '@argiva/domain';
import { revalidatePath } from 'next/cache';
import { failed, type StaffFormState } from '../../../../components/admin/form-state';
import type { Viewer } from '../../../../server/auth/guard';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { addStaff, resetAuthenticator, resetPassword, setActive, setRole, type StaffRefusal } from '../../../../server/admin/staff';

/*
 * Staff changes (Owner only). Each action asks the guard first; the staff service then checks
 * again, in the database, that the person asking is still an active Owner.
 */

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

const FIELDS: Partial<Record<StaffRefusal['reason'], string>> = {
  invalid_name: 'name',
  invalid_email: 'email',
  duplicate_email: 'email',
  invalid_role: 'role',
};

async function asOwner(change: (viewer: Viewer) => Promise<StaffFormState | StaffRefusal>): Promise<StaffFormState> {
  const gate = await openAdminAction('staff.manage');
  if (!gate.allowed) return failed(gate.message);
  const result = await change(gate.viewer);
  if ('ok' in result) return failed(result.message, FIELDS[result.reason]);
  // The list shows the change.
  revalidatePath('/admin/staff');
  return result;
}

const done = (message: string): StaffFormState => ({ status: 'success', message });

export async function addStaffAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const name = text(data, 'name');
    // The service refuses anything that is not an admin role.
    const result = await addStaff(viewer, { name, email: text(data, 'email'), role: text(data, 'role') as AdminRole });
    return result.ok ? { status: 'password', name: name.trim(), temporaryPassword: result.temporaryPassword } : result;
  });
}

export async function setRoleAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const result = await setRole(viewer, { userId: text(data, 'userId'), role: text(data, 'role') as AdminRole });
    return result.ok ? done('Role saved.') : result;
  });
}

export async function deactivateAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const result = await setActive(viewer, { userId: text(data, 'userId'), active: false });
    return result.ok ? done('Deactivated. They are signed out and cannot sign in.') : result;
  });
}

export async function reactivateAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const result = await setActive(viewer, { userId: text(data, 'userId'), active: true });
    return result.ok ? done('Reactivated. They can sign in again.') : result;
  });
}

export async function resetPasswordAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const userId = text(data, 'userId');
    // Resetting your own would sign you out before you saw the new password.
    if (userId.toLowerCase() === viewer.id.toLowerCase()) {
      return failed('You cannot reset your own password here. Ask another Owner to do it.');
    }
    const result = await resetPassword(viewer, { userId });
    return result.ok ? { status: 'password', name: text(data, 'name'), temporaryPassword: result.temporaryPassword } : result;
  });
}

export async function resetAuthenticatorAction(data: FormData): Promise<StaffFormState> {
  return asOwner(async (viewer) => {
    const userId = text(data, 'userId');
    // It replaces the password too, so resetting your own would sign you out before you saw it.
    if (userId.toLowerCase() === viewer.id.toLowerCase()) {
      return failed('You cannot reset your own authenticator here. Ask another Owner to do it.');
    }
    const result = await resetAuthenticator(viewer, { userId });
    return result.ok ? { status: 'password', name: text(data, 'name'), temporaryPassword: result.temporaryPassword } : result;
  });
}
