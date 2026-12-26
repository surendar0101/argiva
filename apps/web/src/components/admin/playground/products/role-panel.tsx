/** The "Try as" switch, and what the chosen role can and cannot do, with the reason. */
import { can, changeMode, mayClearPrice, type AdminRole } from '@argiva/domain';
import styles from '../../admin.module.css';
import own from '../playground.module.css';

export const ROLE_LABELS: Record<AdminRole, string> = { owner: 'Owner', manager: 'Manager', catalog_editor: 'Catalog Editor' };

/** What the chosen role may do, read from the same permission rules as the real screens. */
function abilities(role: AdminRole): { can: boolean; what: string; why: string }[] {
  const mode = changeMode(role);
  const senior = can(role, 'products.manage');
  return [
    {
      can: can(role, 'products.edit'),
      what: 'Add, change and copy products',
      why: senior ? '' : 'Only while a product is a draft. A published one is changed by the Owner and Managers.',
    },
    {
      can: can(role, 'stock.edit'),
      what: 'Add pieces, change stock counts, mark pieces sold or withdrawn',
      why: 'Everyone who handles stock keeps it up to date.',
    },
    {
      can: senior,
      what: 'Put a sold or withdrawn piece back',
      why: senior ? '' : 'Only the Owner and Managers restock, so a sold piece is not offered again by mistake.',
    },
    {
      can: can(role, 'products.price'),
      what: 'Set prices and charges',
      why:
        mode === 'apply'
          ? 'A price you save is used at once.'
          : mode === 'request'
            ? 'A price you send waits until the Owner approves it. Charge changes apply at once, unless they would clear a saved price.'
            : 'The Owner and Managers set prices. A saved price or charge cannot be changed by this role.',
    },
    {
      can: mayClearPrice(role),
      what: 'Make a change that clears or removes a saved price',
      why: mayClearPrice(role)
        ? 'The weight or charges behind a worked out price, or removing a priced size.'
        : 'Only the Owner. Ask the Owner to make the change.',
    },
    {
      can: can(role, 'pricing.approve'),
      what: 'Approve or reject a waiting price',
      why: can(role, 'pricing.approve') ? '' : 'Only the Owner approves, so every Manager’s price is checked.',
    },
    { can: senior, what: 'Archive and restore products', why: senior ? '' : 'Only the Owner and Managers.' },
    {
      can: can(role, 'lists.manage'),
      what: 'Change size lists, occasions, styles and the low-stock limit',
      why: can(role, 'lists.manage') ? '' : 'Only the Owner and Managers.',
    },
    {
      can: can(role, 'settings.edit'),
      what: 'Change the silver rate, charges, rounding and GST',
      why: can(role, 'settings.edit')
        ? ''
        : mode === 'request'
          ? 'In practice only the Owner does. In the real admin a Manager can also ask for a silver rate change, which the Owner approves.'
          : 'Only the Owner, in practice and for rounding and GST in the real admin.',
    },
  ];
}

export function RolePanel({ role, onChange }: { role: AdminRole; onChange: (role: AdminRole) => void }) {
  const name = ROLE_LABELS[role];
  return (
    <>
      <fieldset className={own.roles}>
        <legend>Try as</legend>
        {(Object.keys(ROLE_LABELS) as AdminRole[]).map((one) => (
          <label key={one} className={styles.checkbox}>
            <input type="radio" name="try-as" value={one} checked={one === role} onChange={() => onChange(one)} />
            <span>{ROLE_LABELS[one]}</span>
          </label>
        ))}
      </fieldset>
      <section aria-label={`What ${role === 'owner' ? 'an' : 'a'} ${name} can do`}>
        <details className={own.details}>
          <summary>What {role === 'owner' ? 'an' : 'a'} {name} can and cannot do</summary>
          <ul className={styles.charges}>
            {abilities(role).map((one) => (
              <li key={one.what}>
                <strong>{one.can ? 'Can' : 'Cannot'}:</strong> {one.what}. {one.why}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
