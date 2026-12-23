import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { Refused } from '../../../../components/admin/refused';
import { AddStaffForm } from '../../../../components/admin/staff/add-staff-form';
import { StaffCard } from '../../../../components/admin/staff/staff-card';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { listStaff } from '../../../../server/admin/staff';
import {
  addStaffAction,
  deactivateAction,
  reactivateAction,
  resetAuthenticatorAction,
  resetPasswordAction,
  setRoleAction,
} from './actions';

export const metadata = { title: 'People' };

export default async function StaffPage() {
  const page = await openAdminPage('staff.manage');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const staff = await listStaff(page.viewer);
  // The service checks the database again; it refuses if the role changed a moment ago.
  if (!staff.ok) return <Refused viewer={page.viewer} />;

  return (
    <>
      <PageHeader title="People" />
      <h2>Add a person</h2>
      <p>You get a temporary password to give them. Nothing is emailed.</p>
      <AddStaffForm action={addStaffAction} />
      <h2>Everyone</h2>
      <ul className={styles.people}>
        {staff.people.map((member) => (
          <StaffCard
            key={member.id}
            member={member}
            isSelf={member.id === page.viewer.id}
            actions={{
              setRole: setRoleAction,
              deactivate: deactivateAction,
              reactivate: reactivateAction,
              resetPassword: resetPasswordAction,
              resetAuthenticator: resetAuthenticatorAction,
            }}
          />
        ))}
      </ul>
    </>
  );
}
