import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddStaffForm } from './add-staff-form';
import { StaffCard, type StaffActions } from './staff-card';

const member = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ravi',
  email: 'ravi@example.test',
  role: 'manager' as const,
  active: true,
  mustChangePassword: false,
  authenticatorSetUp: true,
};

function actions() {
  return {
    setRole: vi.fn<StaffActions['setRole']>().mockResolvedValue({ status: 'success', message: 'Role saved.' }),
    deactivate: vi.fn<StaffActions['deactivate']>().mockResolvedValue({ status: 'success', message: 'Ravi is deactivated.' }),
    reactivate: vi.fn<StaffActions['reactivate']>().mockResolvedValue({ status: 'success', message: 'Ravi can sign in again.' }),
    resetPassword: vi.fn<StaffActions['resetPassword']>().mockResolvedValue({ status: 'password', name: 'Ravi', temporaryPassword: 'abcde-FGHIJ-12345-klmno' }),
    resetAuthenticator: vi.fn<StaffActions['resetAuthenticator']>().mockResolvedValue({ status: 'password', name: 'Ravi', temporaryPassword: 'abcde-FGHIJ-12345-klmno' }),
  };
}

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

afterEach(cleanup);

describe('StaffCard', () => {
  it.each([
    ['Deactivate Ravi', 'Yes, deactivate', 'deactivate'],
    ['Reset password for Ravi', 'Yes, reset the password', 'resetPassword'],
    ['Reset authenticator for Ravi', 'Yes, reset the authenticator', 'resetAuthenticator'],
  ] as const)('asks before "%s", and can be cancelled', async (button, yes, name) => {
    const spies = actions();
    render(<StaffCard member={member} isSelf={false} actions={spies} />);
    await click(button);
    expect(spies[name]).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: /Are you sure/ })).toHaveFocus();
    await click('Cancel');
    expect(screen.queryByRole('button', { name: yes })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toHaveFocus();
    expect(spies[name]).not.toHaveBeenCalled();

    await click(button);
    await click(yes);
    await waitFor(() => expect(spies[name]).toHaveBeenCalledTimes(1));
    expect(spies[name].mock.calls[0]![0].get('userId')).toBe(member.id);
  });

  it.each([
    ['Reset password for Ravi', 'Yes, reset the password'],
    ['Reset authenticator for Ravi', 'Yes, reset the authenticator'],
  ])('"%s" shows a new temporary password once, and forgets it when done', async (button, yes) => {
    const spies = actions();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    render(<StaffCard member={member} isSelf={false} actions={spies} />);
    await click(button);
    expect(screen.getByRole('group', { name: /Are you sure/ })).toHaveTextContent(/old password.*temporary password/i);
    await click(yes);
    expect(await screen.findByText('abcde-FGHIJ-12345-klmno')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Temporary password for Ravi' })).toHaveFocus());
    expect(screen.getByText(/shown only once/i)).toBeInTheDocument();
    expect(set).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain('abcde');
    await click('Done');
    expect(screen.queryByText('abcde-FGHIJ-12345-klmno')).not.toBeInTheDocument();
    set.mockRestore();
  });

  it.each([
    ['manager', 'They set up the app again'],
    ['catalog_editor', 'they sign in with the password only'],
  ] as const)('says what a %s does after an authenticator reset', async (role, text) => {
    render(<StaffCard member={{ ...member, role }} isSelf={false} actions={actions()} />);
    await click('Reset authenticator for Ravi');
    expect(screen.getByRole('group', { name: /Are you sure/ })).toHaveTextContent(text);
  });

  it('announces a refusal', async () => {
    const spies = actions();
    spies.setRole.mockResolvedValue({ status: 'error', message: 'There must always be at least one active Owner.' });
    render(<StaffCard member={member} isSelf={false} actions={spies} />);
    await userEvent.selectOptions(screen.getByLabelText('Role for Ravi'), 'catalog_editor');
    await click('Save role for Ravi');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('There must always be at least one active Owner.'));
    expect(screen.getByRole('alert').parentElement).toHaveFocus();
    expect(spies.setRole.mock.calls[0]![0].get('role')).toBe('catalog_editor');
    // The box shows the role they really have, not the refused one.
    expect(screen.getByLabelText('Role for Ravi')).toHaveValue('manager');
  });

  it('saves another person’s role without asking when they are not an Owner', async () => {
    const spies = actions();
    render(<StaffCard member={member} isSelf={false} actions={spies} />);
    await userEvent.selectOptions(screen.getByLabelText('Role for Ravi'), 'owner');
    await click('Save role for Ravi');
    expect(screen.queryByRole('group', { name: /Are you sure/ })).not.toBeInTheDocument();
    await waitFor(() => expect(spies.setRole).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['an Owner stepping down', { ...member, role: 'owner' as const }, false, 'manager', /stop being an Owner/],
    ['your own role', { ...member, role: 'owner' as const }, true, 'catalog_editor', /your own role.*another Owner/i],
    ['your own role when you are not shown as Owner', member, true, 'catalog_editor', /your own role/i],
  ])('asks before changing %s, and can be cancelled', async (_what, who, isSelf, role, text) => {
    const spies = actions();
    render(<StaffCard member={who} isSelf={isSelf} actions={spies} />);
    const box = screen.getByLabelText('Role for Ravi');
    await userEvent.selectOptions(box, role);
    await click('Save role for Ravi');
    expect(spies.setRole).not.toHaveBeenCalled();
    const asked = screen.getByRole('group', { name: /Are you sure/ });
    expect(asked).toHaveFocus();
    expect(asked).toHaveTextContent(text);
    await click('Cancel');
    expect(box).toHaveValue(who.role);
    expect(screen.getByRole('button', { name: 'Save role for Ravi' })).toHaveFocus();
    expect(spies.setRole).not.toHaveBeenCalled();

    await userEvent.selectOptions(box, role);
    await click('Save role for Ravi');
    await click('Yes, change the role');
    await waitFor(() => expect(spies.setRole).toHaveBeenCalledTimes(1));
    expect(spies.setRole.mock.calls[0]![0].get('role')).toBe(role);
  });

  it('does not ask when the role has not been changed', async () => {
    const spies = actions();
    render(<StaffCard member={{ ...member, role: 'owner' }} isSelf actions={spies} />);
    await click('Save role for Ravi');
    expect(screen.queryByRole('group', { name: /Are you sure/ })).not.toBeInTheDocument();
    await waitFor(() => expect(spies.setRole).toHaveBeenCalledTimes(1));
  });

  it('reactivates a deactivated person without asking', async () => {
    const spies = actions();
    render(<StaffCard member={{ ...member, active: false }} isSelf={false} actions={spies} />);
    expect(screen.getByText('Deactivated')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate Ravi' })).not.toBeInTheDocument();
    await click('Reactivate Ravi');
    await waitFor(() => expect(spies.reactivate).toHaveBeenCalled());
    expect(await screen.findByRole('status')).toHaveTextContent('Ravi can sign in again.');
  });

  it('does not let an Owner reset their own password or authenticator here, and warns that other changes sign them out', async () => {
    render(<StaffCard member={{ ...member, role: 'owner' }} isSelf actions={actions()} />);
    expect(screen.queryByRole('button', { name: /Reset password/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset authenticator/ })).not.toBeInTheDocument();
    expect(screen.getByText(/another Owner can reset your password or authenticator/i)).toBeInTheDocument();
    await click('Deactivate Ravi');
    expect(screen.getByRole('group', { name: /Are you sure/ })).toHaveTextContent('You will be signed out');
  });
});

describe('AddStaffForm', () => {
  it('shows the one-time password after adding, with an empty form for the next person', async () => {
    const action = vi.fn().mockResolvedValue({ status: 'password', name: 'Meena', temporaryPassword: 'zzzzz-11111-yyyyy-22222' });
    render(<AddStaffForm action={action} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Meena');
    await userEvent.type(screen.getByLabelText('Email'), 'meena@example.test');
    await userEvent.selectOptions(screen.getByLabelText('Role'), 'catalog_editor');
    await click('Add person');
    expect(await screen.findByText('zzzzz-11111-yyyyy-22222')).toBeInTheDocument();
    expect(Object.fromEntries(action.mock.calls[0]![0] as FormData)).toEqual({ name: 'Meena', email: 'meena@example.test', role: 'catalog_editor' });
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue(''));
  });

  it('keeps what was typed and links a refusal to its field', async () => {
    const action = vi.fn().mockResolvedValue({ status: 'error', message: 'Someone with this email has already been added.', field: 'email' });
    render(<AddStaffForm action={action} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Meena');
    await userEvent.type(screen.getByLabelText('Email'), 'meena@example.test');
    await click('Add person');
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus());
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(/already been added/);
    expect(screen.getByLabelText('Name')).toHaveValue('Meena');
  });
});
