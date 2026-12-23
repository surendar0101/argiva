// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addStaffAction,
  deactivateAction,
  reactivateAction,
  resetAuthenticatorAction,
  resetPasswordAction,
  setRoleAction,
} from './actions';

const m = vi.hoisted(() => ({
  openAdminAction: vi.fn(),
  addStaff: vi.fn(),
  setRole: vi.fn(),
  setActive: vi.fn(),
  resetPassword: vi.fn(),
  resetAuthenticator: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminAction: m.openAdminAction }));
vi.mock('../../../../server/admin/staff', () => ({
  addStaff: m.addStaff,
  setRole: m.setRole,
  setActive: m.setActive,
  resetPassword: m.resetPassword,
  resetAuthenticator: m.resetAuthenticator,
}));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));

const viewer = { id: 'owner-id', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const all = [addStaffAction, setRoleAction, deactivateAction, reactivateAction, resetPasswordAction, resetAuthenticatorAction];
const services = () => [m.addStaff, m.setRole, m.setActive, m.resetPassword, m.resetAuthenticator];

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  for (const service of services()) service.mockResolvedValue({ ok: true, temporaryPassword: 'temp-pass', userId: 'new' });
});

describe('staff actions', () => {
  it.each(all.map((action) => [action.name, action] as const))('%s asks for staff.manage first and does nothing when refused', async (_name, action) => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: 'Your role does not allow this.' });
    expect(await action(form({ userId: 'u2', name: 'N', email: 'n@example.test', role: 'owner' }))).toEqual({
      status: 'error',
      message: 'Your role does not allow this.',
    });
    expect(m.openAdminAction).toHaveBeenCalledWith('staff.manage');
    for (const service of services()) expect(service).not.toHaveBeenCalled();
  });

  it('adds a person and returns their temporary password', async () => {
    const state = await addStaffAction(form({ name: 'Meena', email: 'meena@example.test', role: 'manager' }));
    expect(m.addStaff).toHaveBeenCalledWith(viewer, { name: 'Meena', email: 'meena@example.test', role: 'manager' });
    expect(state).toEqual({ status: 'password', name: 'Meena', temporaryPassword: 'temp-pass' });
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin/staff');
  });

  it.each([
    ['invalid_name', 'name'],
    ['invalid_email', 'email'],
    ['duplicate_email', 'email'],
    ['invalid_role', 'role'],
  ])('shows the refusal %s beside its field', async (reason, field) => {
    m.addStaff.mockResolvedValue({ ok: false, reason, message: 'Plain words.' });
    expect(await addStaffAction(form({}))).toEqual({ status: 'error', message: 'Plain words.', field });
  });

  it('sends a real true or false', async () => {
    await deactivateAction(form({ userId: 'u2', active: 'true' }));
    await reactivateAction(form({ userId: 'u2', active: 'false' }));
    expect(m.setActive.mock.calls).toEqual([
      [viewer, { userId: 'u2', active: false }],
      [viewer, { userId: 'u2', active: true }],
    ]);
  });

  it('shows a refusal message', async () => {
    m.setRole.mockResolvedValue({ ok: false, reason: 'last_owner', message: 'There must always be at least one active Owner.' });
    expect(await setRoleAction(form({ userId: 'u2', role: 'manager' }))).toEqual({
      status: 'error',
      message: 'There must always be at least one active Owner.',
    });
    expect(m.setRole).toHaveBeenCalledWith(viewer, { userId: 'u2', role: 'manager' });
  });

  it('returns a new temporary password with the person’s name', async () => {
    expect(await resetPasswordAction(form({ userId: 'u2', name: 'Ravi' }))).toEqual({ status: 'password', name: 'Ravi', temporaryPassword: 'temp-pass' });
    expect(m.resetPassword).toHaveBeenCalledWith(viewer, { userId: 'u2' });
  });

  it('will not reset the Owner’s own password, which would sign them out before they saw it', async () => {
    expect(await resetPasswordAction(form({ userId: viewer.id }))).toMatchObject({ status: 'error' });
    expect(await resetPasswordAction(form({ userId: viewer.id.toUpperCase() }))).toMatchObject({ status: 'error' });
    expect(m.resetPassword).not.toHaveBeenCalled();
  });

  it('resets an authenticator and returns the new temporary password with the person’s name', async () => {
    expect(await resetAuthenticatorAction(form({ userId: 'u2', name: 'Ravi' }))).toEqual({ status: 'password', name: 'Ravi', temporaryPassword: 'temp-pass' });
    expect(m.resetAuthenticator).toHaveBeenCalledWith(viewer, { userId: 'u2' });
  });

  it('will not reset the Owner’s own authenticator, which would sign them out before they saw the password', async () => {
    expect(await resetAuthenticatorAction(form({ userId: viewer.id }))).toMatchObject({ status: 'error' });
    expect(await resetAuthenticatorAction(form({ userId: viewer.id.toUpperCase() }))).toMatchObject({ status: 'error' });
    expect(m.resetAuthenticator).not.toHaveBeenCalled();
  });
});
