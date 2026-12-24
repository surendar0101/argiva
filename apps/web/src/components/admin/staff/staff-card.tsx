'use client';

import type { AdminRole } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useEffect, useId, useRef, useState } from 'react';
import styles from '../admin.module.css';
import type { StaffFormState } from '../form-state';
import { ROLE_LABELS, ROLE_OPTIONS } from '../roles';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import { TemporaryPassword } from './temporary-password';

export interface StaffMemberView {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  mustChangePassword: boolean;
  authenticatorSetUp: boolean;
}

type Run = (data: FormData) => Promise<StaffFormState>;
export interface StaffActions {
  setRole: Run;
  deactivate: Run;
  reactivate: Run;
  resetPassword: Run;
  resetAuthenticator: Run;
}

/** Changes that are asked about first. */
type Confirmed = 'deactivate' | 'resetPassword' | 'resetAuthenticator' | 'setRole';

function question(kind: Confirmed, name: string, isSelf: boolean, role: AdminRole, currentRole: AdminRole) {
  const signedOut = isSelf ? ' You will be signed out.' : '';
  if (kind === 'setRole') {
    return {
      yes: 'Yes, change the role',
      text: isSelf
        ? `Are you sure you want to change your own role to ${ROLE_LABELS[role]}? What you can open and change here changes at once. If you stop being an Owner, only another Owner can change it back.`
        : `Are you sure you want to change the role of ${name} to ${ROLE_LABELS[role]}? They stop being an Owner: they can no longer manage staff, change settings or approve changes.`,
    };
  }
  if (kind === 'deactivate') {
    return {
      yes: 'Yes, deactivate',
      text: `Are you sure you want to deactivate ${name}? ${isSelf ? 'You will not be able to sign in again until another Owner reactivates you.' : 'They are signed out at once and cannot sign in until reactivated.'}${signedOut}`,
    };
  }
  if (kind === 'resetPassword') {
    return {
      yes: 'Yes, reset the password',
      text: `Are you sure you want to reset the password for ${name}? Their old password stops working, they are signed out, and you get a temporary password to give them.`,
    };
  }
  // A Catalog Editor is never asked to set one up.
  const after = currentRole === 'catalog_editor' ? 'After that they sign in with the password only.' : 'They set up the app again when they sign in.';
  return {
    yes: 'Yes, reset the authenticator',
    text: `Are you sure you want to reset the authenticator for ${name}? Their app codes, backup codes and old password stop working, they are signed out, and you get a temporary password to give them. ${after}`,
  };
}

export function StaffCard({ member, isSelf, actions }: { member: StaffMemberView; isSelf: boolean; actions: StaffActions }) {
  const { state, pending, run, clear } = useAdminAction<StaffFormState, { kind: keyof StaffActions; data: FormData }>(
    ({ kind, data }) => actions[kind](data),
  );
  const [confirming, setConfirming] = useState<Confirmed | null>(null);
  const hydrated = useHydrated();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const roleBox = useRef<HTMLSelectElement>(null);
  const roleForm = useRef<HTMLFormElement>(null);
  // The role waiting to be confirmed.
  const [newRole, setNewRole] = useState<AdminRole>(member.role);

  /** Puts the role box back to the role the person really has. */
  function resetRoleBox() {
    if (roleBox.current) roleBox.current.value = member.role;
  }

  useEffect(() => {
    // A refused change must not leave the box showing a role they do not have.
    if (state.status === 'error' && roleBox.current) roleBox.current.value = member.role;
  }, [state, member.role]);

  useEffect(() => {
    if (confirming) confirmation.current?.focus();
  }, [confirming]);
  // A temporary password takes focus itself.
  useEffect(() => {
    if (state.status === 'error' || state.status === 'success') result.current?.focus();
  }, [state]);

  function send(kind: keyof StaffActions, role?: string) {
    if (pending) return;
    const data = new FormData();
    data.set('userId', member.id);
    data.set('name', member.name);
    if (role !== undefined) data.set('role', role);
    setConfirming(null);
    run({ kind, data });
  }

  function cancel() {
    if (confirming === 'setRole') resetRoleBox();
    setConfirming(null);
    opener.current?.focus();
  }

  function submitRole(role: string) {
    // Changing your own role, or taking away Owner, is asked about first.
    if (role !== member.role && (isSelf || member.role === 'owner')) {
      opener.current = roleForm.current?.querySelector('button') ?? null;
      setNewRole(role as AdminRole);
      setConfirming('setRole');
    } else {
      setConfirming(null);
      send('setRole', role);
    }
  }

  const asks = (kind: Confirmed, label: string, context: string) => (
    <Button
      variant="outline"
      disabled={!hydrated}
      onClick={(event) => {
        opener.current = event.currentTarget;
        setConfirming(kind);
      }}
    >
      {label}{' '}
      <span className="argiva-visually-hidden">{context}</span>
    </Button>
  );

  const asked = confirming ? question(confirming, member.name, isSelf, newRole, member.role) : null;

  return (
    <li className={styles.card}>
      <h3 ref={heading} tabIndex={-1}>
        {member.name}
        {isSelf ? ' (you)' : ''}
      </h3>
      <p className={styles.email}>{member.email}</p>
      <ul className={styles.facts}>
        <li>{ROLE_LABELS[member.role]}</li>
        <li data-tone={member.active ? 'live' : 'off'}>{member.active ? 'Active' : 'Deactivated'}</li>
        <li data-tone={member.authenticatorSetUp ? undefined : 'needs'}>
          {member.authenticatorSetUp ? 'Authenticator set up' : 'Authenticator not set up'}
        </li>
        {member.mustChangePassword ? <li data-tone="needs">Temporary password not yet changed</li> : null}
      </ul>

      <form
        ref={roleForm}
        className={styles.roleForm}
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const role = new FormData(event.currentTarget).get('role');
          if (typeof role === 'string') submitRole(role);
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${id}-role`}>
            Role{' '}
            <span className="argiva-visually-hidden">for {member.name}</span>
          </label>
          <select
            ref={roleBox}
            key={member.role}
            id={`${id}-role`}
            name="role"
            className={styles.input}
            defaultValue={member.role}
            // A question about an earlier choice no longer applies.
            onChange={() => setConfirming((asking) => (asking === 'setRole' ? null : asking))}
          >
            {ROLE_OPTIONS.map(([role, label]) => (
              <option key={role} value={role}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" disabled={!hydrated}>
          Save role <span className="argiva-visually-hidden">for {member.name}</span>
        </Button>
      </form>

      <div className={styles.actions}>
        {member.active ? (
          asks('deactivate', 'Deactivate', member.name)
        ) : (
          <Button variant="outline" disabled={!hydrated} onClick={() => send('reactivate')}>
            Reactivate <span className="argiva-visually-hidden">{member.name}</span>
          </Button>
        )}
        {isSelf ? null : asks('resetPassword', 'Reset password', `for ${member.name}`)}
        {isSelf ? null : asks('resetAuthenticator', 'Reset authenticator', `for ${member.name}`)}
      </div>
      {isSelf ? <p className={styles.hint}>Another Owner can reset your password or authenticator for you.</p> : null}

      {confirming && asked ? (
        <div
          ref={confirmation}
          className={styles.notice}
          role="group"
          aria-labelledby={`${id}-question`}
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === 'Escape') cancel();
          }}
        >
          <p id={`${id}-question`}>{asked.text}</p>
          <div className={styles.actions}>
            <Button onClick={() => send(confirming, confirming === 'setRole' ? newRole : undefined)}>{asked.yes}</Button>
            <Button variant="outline" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <div ref={result} className={styles.result} tabIndex={-1}>
        {pending ? <p role="status">Working…</p> : null}
        {!pending && state.status === 'error' ? (
          <p className={styles.error} role="alert">
            {state.message}
          </p>
        ) : null}
        {!pending && state.status === 'success' ? (
          <p className={styles.success} role="status">
            {state.message}
          </p>
        ) : null}
        {state.status === 'password' ? (
          <TemporaryPassword
            name={state.name}
            password={state.temporaryPassword}
            onDone={() => {
              clear();
              heading.current?.focus();
            }}
          />
        ) : null}
      </div>
    </li>
  );
}
